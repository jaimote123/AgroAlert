"""
AgroAlert - CONTROLADOR de administración (F23, F24, F25)
---------------------------------------------------------------------------
GET    /api/usuarios                lista de usuarios           (usuarios.gestionar)
PATCH  /api/usuarios/{id}           cambiar nombre, rol, activo (usuarios.gestionar)
GET    /api/permisos                catálogo de casillas        (roles.gestionar)
GET    /api/roles                   roles con sus permisos      (roles.gestionar o usuarios.gestionar)
POST   /api/roles  PUT /api/roles/{id}  DELETE /api/roles/{id}  (roles.gestionar)
GET    /api/parametros  PUT /api/parametros/{clave}             (parametros.gestionar)
GET    /api/bitacora                con filtros y páginas       (bitacora.ver)

Candado: nunca puede quedar el sistema sin un usuario activo que pueda
gestionar roles (si no, nadie podría volver a dar permisos).
"""
from datetime import date, datetime, time

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..esquemas import entradas as E
from ..esquemas import salidas as S
from ..modelos.tablas import Bitacora, Parametro, Permiso, Rol, RolPermiso, Usuario
from ..nucleo.basedatos import obtener_db
from ..nucleo.dependencias import ip_cliente, no_encontrado, requiere
from ..servicios import bitacora, parametros

router = APIRouter(prefix="/api", tags=["Administración"])


def _quedan_administradores(db: Session) -> int:
    return db.scalar(
        select(func.count(Usuario.id)).join(RolPermiso, RolPermiso.rol_id == Usuario.rol_id)
        .where(Usuario.activo.is_(True), RolPermiso.permiso_codigo == "roles.gestionar")) or 0


def _exigir_un_admin(db: Session) -> None:
    db.flush()
    if _quedan_administradores(db) == 0:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT,
                            "No se puede: el sistema quedaría sin nadie que pueda gestionar los roles.")


# ---- Usuarios --------------------------------------------------------------
@router.get("/usuarios")
def listar_usuarios(buscar: str | None = None, db: Session = Depends(obtener_db),
                    yo: Usuario = Depends(requiere("usuarios.gestionar"))):
    q = select(Usuario).order_by(Usuario.nombre)
    if buscar:
        patron = f"%{buscar.strip()}%"
        q = q.where(or_(Usuario.nombre.like(patron), Usuario.correo.like(patron)))
    return [S.usuario(u) for u in db.scalars(q).all()]


@router.patch("/usuarios/{usuario_id}")
def editar_usuario(usuario_id: int, datos: E.UsuarioEditar, request: Request, db: Session = Depends(obtener_db),
                   yo: Usuario = Depends(requiere("usuarios.gestionar"))):
    u = db.get(Usuario, usuario_id)
    if not u:
        raise no_encontrado("el usuario")
    cambios = []
    if datos.nombre is not None and datos.nombre != u.nombre:
        u.nombre = datos.nombre
        cambios.append("nombre")
    if datos.rol_id is not None and datos.rol_id != u.rol_id:
        if not db.get(Rol, datos.rol_id):
            raise no_encontrado("el rol")
        u.rol_id = datos.rol_id
        cambios.append(f"rol → {db.get(Rol, datos.rol_id).nombre}")
    if datos.activo is not None and datos.activo != u.activo:
        if u.id == yo.id and not datos.activo:
            raise HTTPException(status.HTTP_409_CONFLICT, "No puede desactivar su propia cuenta.")
        u.activo = datos.activo
        cambios.append("activado" if datos.activo else "desactivado")
    _exigir_un_admin(db)
    db.commit()
    db.refresh(u)
    if cambios:
        bitacora.anotar("EDITAR", yo.id, "usuario", u.id, ", ".join(cambios), ip_cliente(request))
    return S.usuario(u)


# ---- Roles y permisos ------------------------------------------------------
@router.get("/permisos")
def listar_permisos(db: Session = Depends(obtener_db), yo: Usuario = Depends(requiere("roles.gestionar"))):
    return [{"codigo": p.codigo, "nombre": p.nombre, "grupo": p.grupo, "descripcion": p.descripcion}
            for p in db.scalars(select(Permiso).order_by(Permiso.grupo, Permiso.nombre)).all()]


@router.get("/roles")
def listar_roles(db: Session = Depends(obtener_db),
                 yo: Usuario = Depends(requiere("roles.gestionar", "usuarios.gestionar"))):
    conteo = dict(db.execute(select(Usuario.rol_id, func.count()).group_by(Usuario.rol_id)).all())
    return [S.rol(r, conteo.get(r.id, 0)) for r in db.scalars(select(Rol).order_by(Rol.id)).all()]


def _guardar_rol(db: Session, r: Rol, datos: E.RolGuardar) -> None:
    validos = set(db.scalars(select(Permiso.codigo)).all())
    malos = set(datos.permisos) - validos
    if malos:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"Permisos que no existen: {', '.join(sorted(malos))}")
    otro = db.scalar(select(Rol).where(Rol.nombre == datos.nombre, Rol.id != (r.id or 0)))
    if otro:
        raise HTTPException(status.HTTP_409_CONFLICT, "Ya existe un rol con ese nombre.")
    r.nombre, r.descripcion = datos.nombre, datos.descripcion
    r.permisos = [RolPermiso(permiso_codigo=c) for c in sorted(set(datos.permisos))]
    if datos.por_defecto:   # solo un rol puede ser el de los registros nuevos
        for otro_rol in db.scalars(select(Rol).where(Rol.por_defecto.is_(True))).all():
            otro_rol.por_defecto = False
    r.por_defecto = datos.por_defecto


@router.post("/roles", status_code=201)
def crear_rol(datos: E.RolGuardar, request: Request, db: Session = Depends(obtener_db),
              yo: Usuario = Depends(requiere("roles.gestionar"))):
    r = Rol()
    _guardar_rol(db, r, datos)
    db.add(r)
    db.commit()
    db.refresh(r)
    bitacora.anotar("CREAR", yo.id, "rol", r.id, f"{r.nombre}: {', '.join(sorted(r.codigos))}", ip_cliente(request))
    return S.rol(r)


@router.put("/roles/{rol_id}")
def editar_rol(rol_id: int, datos: E.RolGuardar, request: Request, db: Session = Depends(obtener_db),
               yo: Usuario = Depends(requiere("roles.gestionar"))):
    r = db.get(Rol, rol_id)
    if not r:
        raise no_encontrado("el rol")
    _guardar_rol(db, r, datos)
    _exigir_un_admin(db)
    db.commit()
    db.refresh(r)
    bitacora.anotar("EDITAR", yo.id, "rol", r.id, f"{r.nombre}: {', '.join(sorted(r.codigos))}", ip_cliente(request))
    return S.rol(r)


@router.delete("/roles/{rol_id}", status_code=204)
def eliminar_rol(rol_id: int, request: Request, db: Session = Depends(obtener_db),
                 yo: Usuario = Depends(requiere("roles.gestionar"))):
    r = db.get(Rol, rol_id)
    if not r:
        raise no_encontrado("el rol")
    if db.scalar(select(func.count()).where(Usuario.rol_id == rol_id)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Ese rol tiene usuarios. Cámbielos de rol antes de eliminarlo.")
    if r.por_defecto:
        raise HTTPException(status.HTTP_409_CONFLICT, "Es el rol de los registros nuevos. Marque otro antes de eliminarlo.")
    db.delete(r)
    db.commit()
    bitacora.anotar("ELIMINAR", yo.id, "rol", rol_id, r.nombre, ip_cliente(request))


# ---- Parámetros ------------------------------------------------------------
def _parametro(p: Parametro) -> dict:
    return {"clave": p.clave, "valor": p.valor, "tipo": p.tipo, "nombre": p.nombre, "descripcion": p.descripcion,
            "minimo": p.minimo, "maximo": p.maximo,
            "opciones": p.opciones.split(",") if p.opciones else None,
            "actualizado_en": S.iso(p.actualizado_en)}


@router.get("/parametros")
def listar_parametros(db: Session = Depends(obtener_db), yo: Usuario = Depends(requiere("parametros.gestionar"))):
    return [_parametro(p) for p in db.scalars(select(Parametro).order_by(Parametro.nombre)).all()]


@router.put("/parametros/{clave}")
def guardar_parametro(clave: str, datos: E.ParametroGuardar, request: Request, db: Session = Depends(obtener_db),
                      yo: Usuario = Depends(requiere("parametros.gestionar"))):
    p = db.get(Parametro, clave)
    if not p:
        raise no_encontrado("el parámetro")
    try:
        valor = parametros.validar(p, datos.valor)
    except ValueError as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, {"mensaje": str(e), "campos": {"valor": str(e)}})
    anterior = p.valor
    p.valor, p.actualizado_en, p.actualizado_por = valor, datetime.now(), yo.id
    db.commit()
    bitacora.anotar("EDITAR", yo.id, "parametro", None, f"{clave}: {anterior} → {valor}", ip_cliente(request))
    return _parametro(p)


# ---- Bitácora --------------------------------------------------------------
@router.get("/bitacora")
def ver_bitacora(usuario_id: int | None = None, accion: str | None = None,
                 desde: date | None = None, hasta: date | None = None,
                 pagina: int = Query(1, ge=1), por_pagina: int = Query(25, ge=5, le=100),
                 db: Session = Depends(obtener_db), yo: Usuario = Depends(requiere("bitacora.ver"))):
    filtros = []
    if usuario_id:
        filtros.append(Bitacora.usuario_id == usuario_id)
    if accion:
        filtros.append(Bitacora.accion == accion)
    if desde:
        filtros.append(Bitacora.fecha >= datetime.combine(desde, time.min))
    if hasta:
        filtros.append(Bitacora.fecha <= datetime.combine(hasta, time.max))
    total = db.scalar(select(func.count(Bitacora.id)).where(*filtros)) or 0
    filas = db.scalars(select(Bitacora).where(*filtros).order_by(Bitacora.id.desc())
                       .offset((pagina - 1) * por_pagina).limit(por_pagina)).all()
    acciones = db.scalars(select(Bitacora.accion).distinct().order_by(Bitacora.accion)).all()
    return {"total": total, "pagina": pagina, "por_pagina": por_pagina, "acciones": acciones,
            "filas": [{"id": b.id, "fecha": S.iso(b.fecha), "accion": b.accion, "entidad": b.entidad,
                       "entidad_id": b.entidad_id, "detalle": b.detalle, "ip": b.ip,
                       "usuario": {"id": b.usuario.id, "nombre": b.usuario.nombre} if b.usuario else None}
                      for b in filas]}
