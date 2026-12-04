"""
AgroAlert - CONTROLADOR de simulaciones (F9, F10, F11, F12, F14, F15, F16)
---------------------------------------------------------------------------
POST /api/calculo/previsualizar      resumen del cálculo sin guardar (formulario)
POST /api/calculo/comparar           mismo sector con varios sistemas (F16)
GET  /api/simulaciones               vista de datos: filtros, orden y páginas (F14)
POST /api/simulaciones               registrar (queda PENDIENTE) (F9)
GET  /api/simulaciones/{id}          detalle con el cálculo y las alertas
DELETE /api/simulaciones/{id}
POST /api/simulaciones/{id}/calcular (F10)
POST /api/simulaciones/{id}/iniciar | pausar | detener | repetir
POST /api/simulaciones/{id}/avance   {"minuto": n} -> alertas nuevas (F11, F12)
GET  /api/simulaciones/{id}/series   datos para las gráficas (F15)
"""
from datetime import date, datetime, time

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import asc, desc, func, or_, select
from sqlalchemy.orm import Session

from ..esquemas import entradas as E
from ..esquemas import salidas as S
from ..modelos.tablas import (ESTADOS_SIM, Clima, Cultivo, CultivoEtapa, Lectura,
                              Microcontrolador, Parcela, Sector, Simulacion,
                              SistemaRiego, Usuario)
from ..nucleo.basedatos import obtener_db
from ..nucleo.dependencias import (exigir_dueno, ip_cliente, no_encontrado,
                                   puede_ver, requiere, usuario_actual)
from ..servicios import bitacora, campo, parametros
from ..servicios import simulaciones as servicio

router = APIRouter(prefix="/api", tags=["Simulaciones"])
SIMULAR = requiere("simulaciones.usar")


# ---- Utilidades ------------------------------------------------------------
def simulacion_visible(db: Session, id_: int, yo: Usuario) -> Simulacion:
    s = db.get(Simulacion, id_)
    if not s or not puede_ver(yo, s.usuario_id):
        raise no_encontrado("la simulación")
    return s


def _mia(db: Session, id_: int, yo: Usuario) -> Simulacion:
    s = simulacion_visible(db, id_, yo)
    exigir_dueno(yo, s.usuario_id, "la simulación")
    return s


def _error_campo(campo: str, mensaje: str) -> HTTPException:
    return HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, {"mensaje": mensaje, "campos": {campo: mensaje}})


def _piezas(db: Session, yo: Usuario, sector_id: int, clima_id: int, sistema_ids: list[int]):
    """Trae y valida sector, clima y sistemas; cada error dice qué campo falla."""
    sector = db.get(Sector, sector_id)
    if not sector or sector.parcela.usuario_id != yo.id:
        raise _error_campo("sector_id", "Escoja uno de sus sectores.")
    clima = db.get(Clima, clima_id)
    if not clima or clima.usuario_id not in (None, yo.id):
        raise _error_campo("clima_id", "Escoja un clima de la biblioteca.")
    sistemas = []
    for sid in sistema_ids:
        sis = db.get(SistemaRiego, sid)
        if not sis or sis.usuario_id not in (None, yo.id):
            raise _error_campo("sistema_riego_id", "Escoja un sistema de riego de la biblioteca.")
        sistemas.append(sis)
    return sector, clima, sistemas


def _resultado_json(res, sistema: SistemaRiego) -> dict:
    return {**res.como_dict(), "sistema": S.sistema(sistema)}


# ---- Cálculo sin guardar ---------------------------------------------------
@router.post("/calculo/previsualizar")
def previsualizar(datos: E.Previsualizar, db: Session = Depends(obtener_db), yo: Usuario = Depends(SIMULAR)):
    """Con el agua que hay en el tanque y la humedad que tiene el suelo en la hora de inicio."""
    sector, clima, (sistema,) = _piezas(db, yo, datos.sector_id, datos.clima_id, [datos.sistema_riego_id])
    fecha, valores = datos.hora_inicio or datetime.now(), parametros.todos(db)
    humedad = servicio.humedad_actual(sector, fecha, valores)
    res = servicio.resultado_para(db, sector=sector, clima=clima, sistema=sistema, valores=valores,
                                  reserva_l=sector.parcela.tanque_nivel_l, fecha=fecha, humedad=humedad)
    return {**_resultado_json(res, sistema), "humedad_actual_pct": humedad,
            "humedad_medida": sector.humedad_pct is not None,
            "humedad_ideal_pct": sector.etapa.cultivo.humedad_ideal_pct,
            "tanque_capacidad_l": sector.parcela.tanque_capacidad_l,
            "riego_activo": _riego_activo_json(db, sector)}


def _riego_activo_json(db: Session, sector: Sector) -> dict | None:
    activo = campo.riego_activo(db, sector.parcela_id)
    return activo and {"id": activo.id, "estado": activo.estado, "sector": activo.sector.nombre}


@router.post("/calculo/comparar")
def comparar(datos: E.Comparar, db: Session = Depends(obtener_db), yo: Usuario = Depends(SIMULAR)):
    sector, clima, sistemas = _piezas(db, yo, datos.sector_id, datos.clima_id, list(dict.fromkeys(datos.sistemas)))
    fecha, valores = datos.hora_inicio or datetime.now(), parametros.todos(db)
    reserva = datos.reserva_tanque_l or sector.parcela.tanque_nivel_l
    filas = [_resultado_json(servicio.resultado_para(db, sector=sector, clima=clima, sistema=s,
                                                     reserva_l=reserva, fecha=fecha, valores=valores), s)
             for s in sistemas]
    mejor = min(filas, key=lambda f: f["litros_necesarios"])
    return {"sector": S.sector(sector), "clima": {"id": clima.id, "nombre": clima.nombre},
            "filas": filas, "recomendado_id": mejor["sistema"]["id"],
            "ahorro_litros": round(max(f["litros_necesarios"] for f in filas) - mejor["litros_necesarios"], 2)}


# ---- Vista de datos (F14) --------------------------------------------------
ORDENES = {
    "fecha": Simulacion.hora_inicio, "creado": Simulacion.creado_en, "estado": Simulacion.estado,
    "litros": Simulacion.litros_necesarios, "duracion": Simulacion.duracion_min,
    "parcela": Parcela.nombre, "sector": Sector.nombre, "cultivo": Cultivo.nombre,
    "sistema": SistemaRiego.nombre, "usuario": Usuario.nombre,
}


@router.get("/simulaciones")
def listar(parcela_id: int | None = None, sector_id: int | None = None, cultivo_id: int | None = None,
           sistema_id: int | None = None, estado: str | None = None,
           desde: date | None = None, hasta: date | None = None, buscar: str | None = None,
           orden: str = "fecha", direccion: str = Query("desc", pattern="^(asc|desc)$"),
           pagina: int = Query(1, ge=1), por_pagina: int = Query(10, ge=5, le=100),
           db: Session = Depends(obtener_db), yo: Usuario = Depends(usuario_actual)):
    q = (select(Simulacion).join(Sector, Simulacion.sector_id == Sector.id)
         .join(Parcela, Sector.parcela_id == Parcela.id)
         .join(CultivoEtapa, Sector.cultivo_etapa_id == CultivoEtapa.id)
         .join(Cultivo, CultivoEtapa.cultivo_id == Cultivo.id)
         .join(SistemaRiego, Simulacion.sistema_riego_id == SistemaRiego.id)
         .join(Usuario, Simulacion.usuario_id == Usuario.id))
    filtros = [] if yo.puede("datos.ver_todos") else [Simulacion.usuario_id == yo.id]
    if parcela_id:
        filtros.append(Parcela.id == parcela_id)
    if sector_id:
        filtros.append(Sector.id == sector_id)
    if cultivo_id:
        filtros.append(Cultivo.id == cultivo_id)
    if sistema_id:
        filtros.append(SistemaRiego.id == sistema_id)
    if estado and estado in ESTADOS_SIM:
        filtros.append(Simulacion.estado == estado)
    if desde:
        filtros.append(Simulacion.hora_inicio >= datetime.combine(desde, time.min))
    if hasta:
        filtros.append(Simulacion.hora_inicio <= datetime.combine(hasta, time.max))
    if buscar:
        patron = f"%{buscar.strip()}%"
        filtros.append(or_(Parcela.nombre.like(patron), Sector.nombre.like(patron), Cultivo.nombre.like(patron),
                           SistemaRiego.nombre.like(patron), Usuario.nombre.like(patron)))
    q = q.where(*filtros)
    total = db.scalar(select(func.count()).select_from(q.subquery())) or 0
    columna = ORDENES.get(orden, Simulacion.hora_inicio)
    q = q.order_by((asc if direccion == "asc" else desc)(columna), desc(Simulacion.id))
    filas = db.scalars(q.offset((pagina - 1) * por_pagina).limit(por_pagina)).unique().all()
    return {"total": total, "pagina": pagina, "por_pagina": por_pagina,
            "filas": [S.simulacion(s, yo) for s in filas]}


# ---- Registrar y ver -------------------------------------------------------
@router.post("/simulaciones", status_code=201)
def crear(datos: E.SimulacionCrear, request: Request, db: Session = Depends(obtener_db), yo: Usuario = Depends(SIMULAR)):
    sector, clima, (sistema,) = _piezas(db, yo, datos.sector_id, datos.clima_id, [datos.sistema_riego_id])
    if not db.get(Microcontrolador, datos.microcontrolador_id):
        raise _error_campo("microcontrolador_id", "Escoja un microcontrolador de la biblioteca.")
    reserva = servicio.exigir_agua(sector)   # al calcular se vuelve a leer el tanque
    s = Simulacion(usuario_id=yo.id, **datos.model_dump(), reserva_tanque_l=reserva, estado="PENDIENTE")
    db.add(s)
    db.commit()
    db.refresh(s)
    bitacora.anotar("CREAR", yo.id, "simulacion", s.id, f"{sector.parcela.nombre} · {sector.nombre}", ip_cliente(request))
    return S.simulacion(s, yo, completa=True)


@router.get("/simulaciones/{id_}")
def ver(id_: int, db: Session = Depends(obtener_db), yo: Usuario = Depends(usuario_actual)):
    return S.simulacion(simulacion_visible(db, id_, yo), yo, completa=True)


@router.delete("/simulaciones/{id_}", status_code=204)
def eliminar(id_: int, request: Request, db: Session = Depends(obtener_db), yo: Usuario = Depends(SIMULAR)):
    s = _mia(db, id_, yo)
    db.delete(s)
    db.commit()
    bitacora.anotar("ELIMINAR", yo.id, "simulacion", id_, None, ip_cliente(request))


# ---- Ciclo de vida ---------------------------------------------------------
@router.post("/simulaciones/{id_}/calcular")
def calcular(id_: int, request: Request, db: Session = Depends(obtener_db), yo: Usuario = Depends(SIMULAR)):
    s = servicio.calcular(db, _mia(db, id_, yo))
    bitacora.anotar("CALCULAR", yo.id, "simulacion", s.id,
                    f"{s.litros_necesarios} L en {s.duracion_min} min", ip_cliente(request))
    return S.simulacion(s, yo, completa=True)


@router.post("/simulaciones/{id_}/iniciar")
def iniciar(id_: int, db: Session = Depends(obtener_db), yo: Usuario = Depends(SIMULAR)):
    s = _mia(db, id_, yo)
    nuevas = servicio.iniciar(db, s)
    return {"simulacion": S.simulacion(s, yo, completa=True), "alertas_nuevas": [S.alerta(a) for a in nuevas]}


@router.post("/simulaciones/{id_}/pausar")
def pausar(id_: int, db: Session = Depends(obtener_db), yo: Usuario = Depends(SIMULAR)):
    s = _mia(db, id_, yo)
    servicio.pausar(db, s)
    return S.simulacion(s, yo, completa=True)


@router.post("/simulaciones/{id_}/avance")
def avance(id_: int, datos: E.Avance, db: Session = Depends(obtener_db), yo: Usuario = Depends(SIMULAR)):
    s = _mia(db, id_, yo)
    nuevas = servicio.avanzar(db, s, datos.minuto)
    return {"estado": s.estado, "minuto_actual": s.minuto_actual, "alertas_nuevas": [S.alerta(a) for a in nuevas]}


@router.post("/simulaciones/{id_}/detener")
def detener(id_: int, request: Request, db: Session = Depends(obtener_db), yo: Usuario = Depends(SIMULAR)):
    s = _mia(db, id_, yo)
    servicio.detener(db, s)
    bitacora.anotar("DETENER", yo.id, "simulacion", s.id, f"en el minuto {s.minuto_actual}", ip_cliente(request))
    return S.simulacion(s, yo, completa=True)


@router.post("/simulaciones/{id_}/repetir", status_code=201)
def repetir(id_: int, request: Request, db: Session = Depends(obtener_db), yo: Usuario = Depends(SIMULAR)):
    """Crea una simulación nueva con los mismos datos (la vieja queda intacta).

    Arranca desde el campo como está AHORA: el agua que le quedó al tanque y
    la humedad del suelo. La hora de inicio es la de ahora (si la original era
    más tarde, se deja esa, para no regar "antes" del riego anterior)."""
    o = _mia(db, id_, yo)
    reserva = servicio.exigir_agua(o.sector)
    s = Simulacion(usuario_id=yo.id, sector_id=o.sector_id, clima_id=o.clima_id, sistema_riego_id=o.sistema_riego_id,
                   microcontrolador_id=o.microcontrolador_id, reserva_tanque_l=reserva,
                   hora_inicio=max(datetime.now().replace(second=0, microsecond=0), o.hora_inicio), estado="PENDIENTE")
    db.add(s)
    db.commit()
    db.refresh(s)
    bitacora.anotar("CREAR", yo.id, "simulacion", s.id, f"Repetición de la n.º {o.id}", ip_cliente(request))
    return S.simulacion(servicio.calcular(db, s), yo, completa=True)


# ---- Gráficas (F15) --------------------------------------------------------
@router.get("/simulaciones/{id_}/series")
def series(id_: int, todo: bool = False, db: Session = Depends(obtener_db), yo: Usuario = Depends(usuario_actual)):
    """Lecturas hasta el minuto en que va la reproducción.

    Con todo=true y si el que pide es el dueño, manda la película completa:
    el frontend la usa para animar sin pedirle al servidor cada minuto.
    """
    s = simulacion_visible(db, id_, yo)
    tope = (s.minuto_fin or 0) if (todo and s.usuario_id == yo.id) else s.minuto_actual
    lecturas = db.scalars(select(Lectura).where(Lectura.simulacion_id == s.id, Lectura.minuto <= tope)
                          .order_by(Lectura.minuto)).all()
    return {"simulacion_id": s.id, "estado": s.estado, "minuto_actual": s.minuto_actual, "minuto_fin": s.minuto_fin,
            "reserva_tanque_l": s.reserva_tanque_l, "umbral_tanque_pct": s.umbral_tanque_pct,
            "humedad_ideal_pct": s.sector.etapa.cultivo.humedad_ideal_pct,
            "lecturas": [S.lectura(x) for x in lecturas],
            "alertas": [{"tipo": a.tipo, "minuto": a.minuto, "mensaje": a.mensaje} for a in s.alertas]}
