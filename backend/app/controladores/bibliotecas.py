"""
AgroAlert - CONTROLADOR de bibliotecas (F5, F6, F7, F8)
---------------------------------------------------------------------------
GET /api/tipos-suelo        GET /api/sensores
/api/cultivos               GET, POST, PUT /{id}, DELETE /{id}
/api/climas                 GET (con la ETo calculada), POST, PUT, DELETE
/api/sistemas-riego         GET, POST, PUT, DELETE
/api/microcontroladores     GET, POST, PUT, DELETE (solo bibliotecas.sistema)

Quién ve y quién edita:
* Se ven los registros del sistema (usuario_id NULL) y los propios.
* Los del sistema solo los edita quien tenga bibliotecas.sistema.
* Los propios los crea quien tenga bibliotecas.propias y solo los edita su dueño.
* Quien tiene bibliotecas.sistema crea registros del sistema (sin dueño).
* Si algo está en uso (un sector o una simulación lo usan) no se deja borrar.
"""
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..esquemas import entradas as E
from ..esquemas import salidas as S
from ..modelos.tablas import (Clima, Cultivo, CultivoEtapa, MicroSensor,
                              Microcontrolador, Sensor, SistemaRiego, TipoSuelo, Usuario)
from ..nucleo.basedatos import obtener_db
from ..nucleo.dependencias import ip_cliente, no_encontrado, requiere, usuario_actual
from ..servicios import bitacora, parametros
from ..servicios.simulaciones import eto_de_clima

router = APIRouter(prefix="/api", tags=["Bibliotecas"])
CREAR = requiere("bibliotecas.propias", "bibliotecas.sistema")


def _visibles(modelo, yo: Usuario):
    return or_(modelo.usuario_id.is_(None), modelo.usuario_id == yo.id)


def _dueno_nuevo(yo: Usuario) -> int | None:
    """Quien edita las bibliotecas del sistema crea registros del sistema."""
    return None if yo.puede("bibliotecas.sistema") else yo.id


def _puede_editar(registro, yo: Usuario, que: str) -> None:
    if registro.usuario_id is None and not yo.puede("bibliotecas.sistema"):
        raise HTTPException(status.HTTP_403_FORBIDDEN, f"{que} es del sistema; solo el administrador lo cambia.")
    if registro.usuario_id is not None and registro.usuario_id != yo.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, f"Solo quien creó {que.lower()} puede cambiarlo.")


def _obtener(db: Session, modelo, id_: int, yo: Usuario, que: str):
    r = db.get(modelo, id_)
    if not r or (getattr(r, "usuario_id", None) not in (None, yo.id)):
        raise no_encontrado(que)
    return r


def _borrar(db: Session, registro, que: str) -> None:
    try:
        db.delete(registro)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, f"No se puede eliminar: {que} está en uso en un sector o una simulación.")


# ---- Catálogos fijos -------------------------------------------------------
@router.get("/tipos-suelo")
def tipos_suelo(db: Session = Depends(obtener_db), yo: Usuario = Depends(usuario_actual)):
    return [{"id": t.id, "nombre": t.nombre, "descripcion": t.descripcion}
            for t in db.scalars(select(TipoSuelo).order_by(TipoSuelo.id)).all()]


@router.get("/sensores")
def sensores(db: Session = Depends(obtener_db), yo: Usuario = Depends(usuario_actual)):
    return [{"id": s.id, "codigo": s.codigo, "nombre": s.nombre, "modelo": s.modelo, "unidad": s.unidad,
             "senal": s.senal} for s in db.scalars(select(Sensor).order_by(Sensor.id)).all()]


# ---- Cultivos --------------------------------------------------------------
@router.get("/cultivos")
def listar_cultivos(db: Session = Depends(obtener_db), yo: Usuario = Depends(usuario_actual)):
    return [S.cultivo(c, yo) for c in db.scalars(select(Cultivo).where(_visibles(Cultivo, yo)).order_by(Cultivo.nombre)).all()]


def _llenar_cultivo(c: Cultivo, datos: E.CultivoGuardar) -> None:
    c.nombre, c.humedad_ideal_pct, c.descripcion = datos.nombre, datos.humedad_ideal_pct, datos.descripcion
    # Las etapas se actualizan por su orden para no romper los sectores que ya las usan
    actuales = {e.orden: e for e in c.etapas}
    nuevas = []
    for orden, et in enumerate(datos.etapas, start=1):
        e = actuales.get(orden) or CultivoEtapa(orden=orden)
        e.nombre, e.kc, e.dias = et.nombre, et.kc, et.dias
        nuevas.append(e)
    c.etapas = nuevas


@router.post("/cultivos", status_code=201)
def crear_cultivo(datos: E.CultivoGuardar, request: Request, db: Session = Depends(obtener_db), yo: Usuario = Depends(CREAR)):
    c = Cultivo(usuario_id=_dueno_nuevo(yo))
    _llenar_cultivo(c, datos)
    db.add(c)
    db.commit()
    db.refresh(c)
    bitacora.anotar("CREAR", yo.id, "cultivo", c.id, c.nombre, ip_cliente(request))
    return S.cultivo(c, yo)


@router.put("/cultivos/{id_}")
def editar_cultivo(id_: int, datos: E.CultivoGuardar, request: Request, db: Session = Depends(obtener_db),
                   yo: Usuario = Depends(usuario_actual)):
    c = _obtener(db, Cultivo, id_, yo, "el cultivo")
    _puede_editar(c, yo, "El cultivo")
    _llenar_cultivo(c, datos)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "No se pueden quitar etapas que ya usa algún sector.")
    db.refresh(c)
    bitacora.anotar("EDITAR", yo.id, "cultivo", c.id, c.nombre, ip_cliente(request))
    return S.cultivo(c, yo)


@router.delete("/cultivos/{id_}", status_code=204)
def eliminar_cultivo(id_: int, request: Request, db: Session = Depends(obtener_db), yo: Usuario = Depends(usuario_actual)):
    c = _obtener(db, Cultivo, id_, yo, "el cultivo")
    _puede_editar(c, yo, "El cultivo")
    _borrar(db, c, "el cultivo")
    bitacora.anotar("ELIMINAR", yo.id, "cultivo", id_, c.nombre, ip_cliente(request))


# ---- Climas ----------------------------------------------------------------
@router.get("/climas")
def listar_climas(db: Session = Depends(obtener_db), yo: Usuario = Depends(usuario_actual)):
    p, hoy = parametros.todos(db), datetime.now()
    return [S.clima(c, yo, round(eto_de_clima(db, c, hoy, p), 2))
            for c in db.scalars(select(Clima).where(_visibles(Clima, yo)).order_by(Clima.nombre)).all()]


def _llenar(registro, datos) -> None:
    for campo, valor in datos.model_dump(exclude={"sensores", "etapas"}).items():
        setattr(registro, campo, valor)


@router.post("/climas", status_code=201)
def crear_clima(datos: E.ClimaGuardar, request: Request, db: Session = Depends(obtener_db), yo: Usuario = Depends(CREAR)):
    c = Clima(usuario_id=_dueno_nuevo(yo))
    _llenar(c, datos)
    db.add(c)
    db.commit()
    db.refresh(c)
    bitacora.anotar("CREAR", yo.id, "clima", c.id, c.nombre, ip_cliente(request))
    return S.clima(c, yo, round(eto_de_clima(db, c, datetime.now()), 2))


@router.put("/climas/{id_}")
def editar_clima(id_: int, datos: E.ClimaGuardar, request: Request, db: Session = Depends(obtener_db),
                 yo: Usuario = Depends(usuario_actual)):
    c = _obtener(db, Clima, id_, yo, "el clima")
    _puede_editar(c, yo, "El clima")
    _llenar(c, datos)
    db.commit()
    bitacora.anotar("EDITAR", yo.id, "clima", c.id, c.nombre, ip_cliente(request))
    return S.clima(c, yo, round(eto_de_clima(db, c, datetime.now()), 2))


@router.delete("/climas/{id_}", status_code=204)
def eliminar_clima(id_: int, request: Request, db: Session = Depends(obtener_db), yo: Usuario = Depends(usuario_actual)):
    c = _obtener(db, Clima, id_, yo, "el clima")
    _puede_editar(c, yo, "El clima")
    _borrar(db, c, "el clima")
    bitacora.anotar("ELIMINAR", yo.id, "clima", id_, c.nombre, ip_cliente(request))


# ---- Sistemas de riego -----------------------------------------------------
@router.get("/sistemas-riego")
def listar_sistemas(db: Session = Depends(obtener_db), yo: Usuario = Depends(usuario_actual)):
    return [S.sistema(s, yo) for s in db.scalars(
        select(SistemaRiego).where(_visibles(SistemaRiego, yo)).order_by(SistemaRiego.eficiencia_pct.desc())).all()]


@router.post("/sistemas-riego", status_code=201)
def crear_sistema(datos: E.SistemaGuardar, request: Request, db: Session = Depends(obtener_db), yo: Usuario = Depends(CREAR)):
    s = SistemaRiego(usuario_id=_dueno_nuevo(yo))
    _llenar(s, datos)
    db.add(s)
    db.commit()
    db.refresh(s)
    bitacora.anotar("CREAR", yo.id, "sistema_riego", s.id, s.nombre, ip_cliente(request))
    return S.sistema(s, yo)


@router.put("/sistemas-riego/{id_}")
def editar_sistema(id_: int, datos: E.SistemaGuardar, request: Request, db: Session = Depends(obtener_db),
                   yo: Usuario = Depends(usuario_actual)):
    s = _obtener(db, SistemaRiego, id_, yo, "el sistema de riego")
    _puede_editar(s, yo, "El sistema de riego")
    _llenar(s, datos)
    db.commit()
    bitacora.anotar("EDITAR", yo.id, "sistema_riego", s.id, s.nombre, ip_cliente(request))
    return S.sistema(s, yo)


@router.delete("/sistemas-riego/{id_}", status_code=204)
def eliminar_sistema(id_: int, request: Request, db: Session = Depends(obtener_db), yo: Usuario = Depends(usuario_actual)):
    s = _obtener(db, SistemaRiego, id_, yo, "el sistema de riego")
    _puede_editar(s, yo, "El sistema de riego")
    _borrar(db, s, "el sistema de riego")
    bitacora.anotar("ELIMINAR", yo.id, "sistema_riego", id_, s.nombre, ip_cliente(request))


# ---- Microcontroladores ----------------------------------------------------
@router.get("/microcontroladores")
def listar_micros(db: Session = Depends(obtener_db), yo: Usuario = Depends(usuario_actual)):
    return [S.micro(m) for m in db.scalars(select(Microcontrolador).order_by(Microcontrolador.id)).all()]


def _llenar_micro(db: Session, m: Microcontrolador, datos: E.MicroGuardar) -> None:
    _llenar(m, datos)
    ids = [x.sensor_id for x in datos.sensores]
    if len(ids) != len(set(ids)):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Un sensor no puede ir conectado dos veces.")
    if ids and len(db.scalars(select(Sensor.id).where(Sensor.id.in_(ids))).all()) != len(ids):
        raise no_encontrado("uno de los sensores")
    m.conexiones = [MicroSensor(sensor_id=x.sensor_id, pin=x.pin) for x in datos.sensores]


@router.post("/microcontroladores", status_code=201)
def crear_micro(datos: E.MicroGuardar, request: Request, db: Session = Depends(obtener_db),
                yo: Usuario = Depends(requiere("bibliotecas.sistema"))):
    m = Microcontrolador()
    _llenar_micro(db, m, datos)
    db.add(m)
    db.commit()
    db.refresh(m)
    bitacora.anotar("CREAR", yo.id, "microcontrolador", m.id, m.nombre, ip_cliente(request))
    return S.micro(m)


@router.put("/microcontroladores/{id_}")
def editar_micro(id_: int, datos: E.MicroGuardar, request: Request, db: Session = Depends(obtener_db),
                 yo: Usuario = Depends(requiere("bibliotecas.sistema"))):
    m = db.get(Microcontrolador, id_)
    if not m:
        raise no_encontrado("el microcontrolador")
    _llenar_micro(db, m, datos)
    db.commit()
    db.refresh(m)
    bitacora.anotar("EDITAR", yo.id, "microcontrolador", m.id, m.nombre, ip_cliente(request))
    return S.micro(m)


@router.delete("/microcontroladores/{id_}", status_code=204)
def eliminar_micro(id_: int, request: Request, db: Session = Depends(obtener_db),
                   yo: Usuario = Depends(requiere("bibliotecas.sistema"))):
    m = db.get(Microcontrolador, id_)
    if not m:
        raise no_encontrado("el microcontrolador")
    _borrar(db, m, "el microcontrolador")
    bitacora.anotar("ELIMINAR", yo.id, "microcontrolador", id_, m.nombre, ip_cliente(request))
