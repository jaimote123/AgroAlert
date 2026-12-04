"""
AgroAlert - CONTROLADOR de parcelas y sectores (F5)
---------------------------------------------------------------------------
GET    /api/parcelas                    las mías (o todas con datos.ver_todos)
POST   /api/parcelas   PUT /api/parcelas/{id}   DELETE /api/parcelas/{id}
POST   /api/parcelas/{id}/tanque        llenar el tanque, agregarle agua o fijar su nivel
POST   /api/parcelas/{id}/sectores      agregar zona A, B, C...
PUT    /api/sectores/{id}   DELETE /api/sectores/{id}

Reglas:
* Solo el dueño cambia su parcela y sus sectores.
* La suma de las áreas de los sectores no puede pasar el área de la parcela.
* El cultivo (por su etapa) y el sistema de riego deben ser del sistema o del dueño.
* El tanque no se toca mientras haya un riego andando o en pausa en la parcela.
"""
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..esquemas import entradas as E
from ..esquemas import salidas as S
from ..modelos.tablas import CultivoEtapa, Parcela, Sector, SistemaRiego, TipoSuelo, Usuario
from ..nucleo.basedatos import obtener_db
from ..nucleo.dependencias import (exigir_dueno, ip_cliente, no_encontrado,
                                   puede_ver, requiere, usuario_actual)
from ..servicios import bitacora, campo
from ..servicios.formato import numero

router = APIRouter(prefix="/api", tags=["Parcelas y sectores"])
GESTIONAR = requiere("parcelas.gestionar")


def parcela_visible(db: Session, id_: int, yo: Usuario) -> Parcela:
    p = db.get(Parcela, id_)
    if not p or not puede_ver(yo, p.usuario_id):
        raise no_encontrado("la parcela")
    return p


def _error_campo(campo: str, mensaje: str) -> HTTPException:
    return HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, {"mensaje": mensaje, "campos": {campo: mensaje}})


@router.get("/parcelas")
def listar(db: Session = Depends(obtener_db), yo: Usuario = Depends(usuario_actual)):
    q = select(Parcela).order_by(Parcela.nombre)
    if not yo.puede("datos.ver_todos"):
        q = q.where(Parcela.usuario_id == yo.id)
    return [S.parcela(p, yo) for p in db.scalars(q).all()]


@router.get("/parcelas/{id_}")
def ver(id_: int, db: Session = Depends(obtener_db), yo: Usuario = Depends(usuario_actual)):
    return S.parcela(parcela_visible(db, id_, yo), yo)


@router.post("/parcelas", status_code=201)
def crear(datos: E.ParcelaGuardar, request: Request, db: Session = Depends(obtener_db), yo: Usuario = Depends(GESTIONAR)):
    if not db.get(TipoSuelo, datos.tipo_suelo_id):
        raise _error_campo("tipo_suelo_id", "Escoja un tipo de suelo de la lista.")
    p = Parcela(usuario_id=yo.id, **datos.model_dump(), tanque_nivel_l=datos.tanque_capacidad_l)  # empieza lleno
    db.add(p)
    db.commit()
    db.refresh(p)
    bitacora.anotar("CREAR", yo.id, "parcela", p.id, p.nombre, ip_cliente(request))
    return S.parcela(p, yo)


@router.put("/parcelas/{id_}")
def editar(id_: int, datos: E.ParcelaGuardar, request: Request, db: Session = Depends(obtener_db),
           yo: Usuario = Depends(GESTIONAR)):
    p = parcela_visible(db, id_, yo)
    exigir_dueno(yo, p.usuario_id, "la parcela")
    if not db.get(TipoSuelo, datos.tipo_suelo_id):
        raise _error_campo("tipo_suelo_id", "Escoja un tipo de suelo de la lista.")
    ocupado = sum(s.area_m2 for s in p.sectores)
    if datos.area_m2 < ocupado:
        raise _error_campo("area_m2", f"Los sectores ya ocupan {numero(ocupado, 2)} m²; el área no puede ser menor.")
    if datos.tanque_capacidad_l != p.tanque_capacidad_l and campo.riego_activo(db, p.id):
        raise _error_campo("tanque_capacidad_l", "Hay un riego andando en esta parcela; cambie el tanque cuando termine.")
    for nombre, valor in datos.model_dump().items():
        setattr(p, nombre, valor)
    p.tanque_nivel_l = min(p.tanque_nivel_l, p.tanque_capacidad_l)   # un tanque más pequeño se rebosa
    db.commit()
    bitacora.anotar("EDITAR", yo.id, "parcela", p.id, p.nombre, ip_cliente(request))
    return S.parcela(p, yo)


@router.post("/parcelas/{id_}/tanque")
def tanque(id_: int, datos: E.TanqueCambio, request: Request, db: Session = Depends(obtener_db),
           yo: Usuario = Depends(requiere("simulaciones.usar"))):
    p = parcela_visible(db, id_, yo)
    exigir_dueno(yo, p.usuario_id, "la parcela")
    activo = campo.riego_activo(db, p.id)
    if activo:
        raise HTTPException(status.HTTP_409_CONFLICT,
                            f"Se está regando {activo.sector.nombre} (simulación n.º {activo.id}). "
                            "Espere a que termine o deténgala para cambiar el tanque.")
    if datos.accion != "llenar" and datos.litros is None:
        raise _error_campo("litros", "Escriba cuántos litros.")
    antes = p.tanque_nivel_l
    if datos.accion == "llenar":
        nuevo = p.tanque_capacidad_l
    elif datos.accion == "agregar":
        nuevo = antes + datos.litros
    else:
        nuevo = datos.litros
    if nuevo > p.tanque_capacidad_l + 1e-6:
        raise _error_campo("litros", f"No cabe: el tanque es de {numero(p.tanque_capacidad_l)} L "
                                     f"y tiene {numero(antes)} L (le caben {numero(p.tanque_capacidad_l - antes)} L).")
    p.tanque_nivel_l = round(nuevo, 2)
    db.commit()
    bitacora.anotar("TANQUE", yo.id, "parcela", p.id,
                    f"{p.nombre}: {numero(antes)} L → {numero(p.tanque_nivel_l)} L", ip_cliente(request))
    return S.parcela(p, yo)


@router.delete("/parcelas/{id_}", status_code=204)
def eliminar(id_: int, request: Request, db: Session = Depends(obtener_db), yo: Usuario = Depends(GESTIONAR)):
    p = parcela_visible(db, id_, yo)
    exigir_dueno(yo, p.usuario_id, "la parcela")
    db.delete(p)  # se van con ella sus sectores y sus simulaciones (ON DELETE CASCADE)
    db.commit()
    bitacora.anotar("ELIMINAR", yo.id, "parcela", id_, p.nombre, ip_cliente(request))


# ---- Sectores --------------------------------------------------------------
def _validar_sector(db: Session, p: Parcela, datos: E.SectorGuardar, sector_id: int | None) -> None:
    etapa = db.get(CultivoEtapa, datos.cultivo_etapa_id)
    if not etapa or etapa.cultivo.usuario_id not in (None, p.usuario_id):
        raise _error_campo("cultivo_etapa_id", "Escoja un cultivo y una etapa de la biblioteca.")
    sis = db.get(SistemaRiego, datos.sistema_riego_id)
    if not sis or sis.usuario_id not in (None, p.usuario_id):
        raise _error_campo("sistema_riego_id", "Escoja un sistema de riego de la biblioteca.")
    otros = sum(s.area_m2 for s in p.sectores if s.id != sector_id)
    if otros + datos.area_m2 > p.area_m2 + 1e-6:
        libre = max(p.area_m2 - otros, 0)
        raise _error_campo("area_m2", f"Solo quedan {numero(libre, 2)} m² libres en la parcela.")
    if any(s.nombre.lower() == datos.nombre.lower() and s.id != sector_id for s in p.sectores):
        raise _error_campo("nombre", "Ya hay un sector con ese nombre en esta parcela.")


@router.post("/parcelas/{id_}/sectores", status_code=201)
def crear_sector(id_: int, datos: E.SectorGuardar, request: Request, db: Session = Depends(obtener_db),
                 yo: Usuario = Depends(GESTIONAR)):
    p = parcela_visible(db, id_, yo)
    exigir_dueno(yo, p.usuario_id, "la parcela")
    _validar_sector(db, p, datos, None)
    s = Sector(parcela_id=p.id, **datos.model_dump())
    db.add(s)
    db.commit()
    db.refresh(s)
    bitacora.anotar("CREAR", yo.id, "sector", s.id, f"{p.nombre} · {s.nombre}", ip_cliente(request))
    return S.sector(s)


@router.put("/sectores/{id_}")
def editar_sector(id_: int, datos: E.SectorGuardar, request: Request, db: Session = Depends(obtener_db),
                  yo: Usuario = Depends(GESTIONAR)):
    s = db.get(Sector, id_)
    if not s or not puede_ver(yo, s.parcela.usuario_id):
        raise no_encontrado("el sector")
    exigir_dueno(yo, s.parcela.usuario_id, "la parcela")
    _validar_sector(db, s.parcela, datos, s.id)
    for campo, valor in datos.model_dump().items():
        setattr(s, campo, valor)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise _error_campo("nombre", "Ya hay un sector con ese nombre en esta parcela.")
    db.refresh(s)
    bitacora.anotar("EDITAR", yo.id, "sector", s.id, f"{s.parcela.nombre} · {s.nombre}", ip_cliente(request))
    return S.sector(s)


@router.delete("/sectores/{id_}", status_code=204)
def eliminar_sector(id_: int, request: Request, db: Session = Depends(obtener_db), yo: Usuario = Depends(GESTIONAR)):
    s = db.get(Sector, id_)
    if not s or not puede_ver(yo, s.parcela.usuario_id):
        raise no_encontrado("el sector")
    exigir_dueno(yo, s.parcela.usuario_id, "la parcela")
    nombre = f"{s.parcela.nombre} · {s.nombre}"
    db.delete(s)
    db.commit()
    bitacora.anotar("ELIMINAR", yo.id, "sector", id_, nombre, ip_cliente(request))
