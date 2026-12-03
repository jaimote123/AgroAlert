"""
AgroAlert - CONTROLADOR de sesión (F4 y F26)
---------------------------------------------------------------------------
POST /api/auth/registro       crear cuenta (si el registro está abierto)
POST /api/auth/ingreso        entrar con correo y contraseña -> token
GET  /api/auth/yo             quién soy, mi rol y mis permisos
POST /api/auth/cambiar-clave  con la sesión abierta
POST /api/auth/olvide-clave   manda el enlace al correo
POST /api/auth/restablecer    pone la clave nueva con el código del enlace
"""
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from ..esquemas import entradas as E
from ..esquemas import salidas as S
from ..modelos.tablas import Rol, TokenRestablecer, Usuario
from ..nucleo.basedatos import obtener_db
from ..nucleo.config import config
from ..nucleo.dependencias import ip_cliente, usuario_actual
from ..nucleo.seguridad import (cifrar_clave, crear_token, hash_codigo,
                                nuevo_codigo, verificar_clave)
from ..servicios import bitacora, correo, parametros

router = APIRouter(prefix="/api/auth", tags=["Sesión"])


def _respuesta_sesion(db: Session, u: Usuario) -> dict:
    horas = int(parametros.leer(db, "sesion_horas"))
    return {"token": crear_token(u.id, horas), "horas": horas, "usuario": S.usuario(u, con_permisos=True)}


def _por_correo(db: Session, correo_: str) -> Usuario | None:
    return db.scalar(select(Usuario).where(func.lower(Usuario.correo) == correo_.lower()))


@router.post("/registro", status_code=201)
def registro(datos: E.Registro, request: Request, db: Session = Depends(obtener_db)):
    if not parametros.leer(db, "registro_abierto"):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "El registro está cerrado. Pídale una cuenta al administrador.")
    if _por_correo(db, datos.correo):
        raise HTTPException(status.HTTP_409_CONFLICT, "Ya existe una cuenta con ese correo.")
    rol = db.scalar(select(Rol).where(Rol.por_defecto.is_(True)).order_by(Rol.id))
    if not rol:
        raise HTTPException(status.HTTP_500_INTERNAL_SERVER_ERROR, "No hay un rol por defecto configurado.")
    u = Usuario(nombre=datos.nombre, correo=datos.correo.lower(), clave_hash=cifrar_clave(datos.clave),
                rol_id=rol.id, ultimo_ingreso=datetime.now())
    db.add(u)
    db.commit()
    db.refresh(u)
    bitacora.anotar("REGISTRO", u.id, "usuario", u.id, f"Rol {rol.nombre}", ip_cliente(request))
    return _respuesta_sesion(db, u)


@router.post("/ingreso")
def ingreso(datos: E.Ingreso, request: Request, db: Session = Depends(obtener_db)):
    u = _por_correo(db, datos.correo)
    ip = ip_cliente(request)
    # Mismo mensaje si el correo no existe o si la clave está mal: no se le
    # dice a un extraño qué correos están registrados.
    if not u or not verificar_clave(datos.clave, u.clave_hash):
        bitacora.anotar("INGRESO_FALLIDO", u.id if u else None, "usuario", u.id if u else None,
                        f"Correo: {datos.correo}", ip)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "El correo o la contraseña no coinciden.")
    if not u.activo:
        bitacora.anotar("INGRESO_FALLIDO", u.id, "usuario", u.id, "Cuenta desactivada", ip)
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Su cuenta está desactivada. Hable con el administrador.")
    u.ultimo_ingreso = datetime.now()
    db.commit()
    bitacora.anotar("INGRESO", u.id, "usuario", u.id, None, ip)
    return _respuesta_sesion(db, u)


@router.get("/yo")
def yo(u: Usuario = Depends(usuario_actual), db: Session = Depends(obtener_db)):
    return {"usuario": S.usuario(u, con_permisos=True),
            "velocidades": parametros.velocidades(db),
            "umbral_tanque_bajo_pct": parametros.leer(db, "umbral_tanque_bajo_pct")}


@router.post("/cambiar-clave")
def cambiar_clave(datos: E.CambioClave, request: Request, u: Usuario = Depends(usuario_actual),
                  db: Session = Depends(obtener_db)):
    if not verificar_clave(datos.clave_actual, u.clave_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "La contraseña actual no es correcta.")
    u.clave_hash = cifrar_clave(datos.clave_nueva)
    db.commit()
    bitacora.anotar("CAMBIO_CLAVE", u.id, "usuario", u.id, None, ip_cliente(request))
    return {"mensaje": "Contraseña actualizada."}


@router.post("/olvide-clave")
def olvide_clave(datos: E.OlvideClave, request: Request, db: Session = Depends(obtener_db)):
    respuesta = {"mensaje": "Si el correo está registrado, le llegará un enlace para restablecer la contraseña."}
    u = _por_correo(db, datos.correo)
    if not u or not u.activo:
        return respuesta  # misma respuesta: no se revela si el correo existe
    minutos = int(parametros.leer(db, "token_minutos"))
    # Un código nuevo anula los anteriores que no se usaron
    db.execute(update(TokenRestablecer).where(TokenRestablecer.usuario_id == u.id,
                                              TokenRestablecer.usado_en.is_(None))
               .values(usado_en=datetime.now()))
    codigo, codigo_hash = nuevo_codigo()
    db.add(TokenRestablecer(usuario_id=u.id, codigo_hash=codigo_hash,
                            vence_en=datetime.now() + timedelta(minutes=minutos)))
    db.commit()
    enlace = f"{config().FRONTEND_URL}/restablecer?codigo={codigo}"
    correo.enviar(
        u.correo, "AgroAlert: restablecer su contraseña",
        f"Hola {u.nombre}:\n\nPara poner una contraseña nueva entre a este enlace (sirve {minutos} minutos "
        f"y una sola vez):\n\n{enlace}\n\nSi usted no lo pidió, ignore este correo.\n\nAgroAlert")
    bitacora.anotar("OLVIDE_CLAVE", u.id, "usuario", u.id, None, ip_cliente(request))
    return respuesta


@router.post("/restablecer")
def restablecer(datos: E.Restablecer, request: Request, db: Session = Depends(obtener_db)):
    t = db.scalar(select(TokenRestablecer).where(TokenRestablecer.codigo_hash == hash_codigo(datos.codigo)))
    if not t or t.usado_en or t.vence_en < datetime.now():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "El enlace no sirve o ya venció. Pida uno nuevo.")
    u = db.get(Usuario, t.usuario_id)
    u.clave_hash = cifrar_clave(datos.clave_nueva)
    t.usado_en = datetime.now()
    db.commit()
    bitacora.anotar("RESTABLECER_CLAVE", u.id, "usuario", u.id, None, ip_cliente(request))
    return {"mensaje": "Contraseña restablecida. Ya puede ingresar."}
