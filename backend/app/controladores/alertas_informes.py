"""
AgroAlert - CONTROLADOR de alertas, informes y tablero (F12, F13, F17, F18 y la pantalla de inicio)
---------------------------------------------------------------------------
GET  /api/alertas                   centro de notificaciones con filtros (F13)
GET  /api/alertas/resumen           para la campana: no leídas + las últimas 8
POST /api/alertas/{id}/leer         POST /api/alertas/leer-todas
POST /api/simulaciones/{id}/informe {"formato": "pdf"|"word", "secciones": [...]} -> archivo
GET  /api/informes                  historial de informes generados
GET  /api/tablero                   inicio: parcelas, sectores y el último riego de cada uno

Las alertas son SIEMPRE las de mis simulaciones (aunque tenga datos.ver_todos,
la campana no se llena con las alertas de los demás).
"""
from datetime import date, datetime, time

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import Response
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from ..esquemas import entradas as E
from ..esquemas import salidas as S
from ..modelos.tablas import (TIPOS_ALERTA, Alerta, Informe, Lectura, Parcela,
                              Sector, Simulacion, Usuario)
from ..nucleo.basedatos import obtener_db
from ..nucleo.dependencias import ip_cliente, no_encontrado, requiere, usuario_actual
from ..servicios import bitacora
from ..servicios import informes as gen
from .simulaciones import simulacion_visible

router = APIRouter(prefix="/api", tags=["Alertas, informes y tablero"])


def _mis_alertas():
    return (select(Alerta).join(Simulacion, Alerta.simulacion_id == Simulacion.id)
            .join(Sector, Simulacion.sector_id == Sector.id))


# ---- Alertas ---------------------------------------------------------------
@router.get("/alertas")
def listar(tipo: str | None = None, parcela_id: int | None = None, sector_id: int | None = None,
           desde: date | None = None, hasta: date | None = None, leida: bool | None = None,
           pagina: int = Query(1, ge=1), por_pagina: int = Query(20, ge=5, le=100),
           db: Session = Depends(obtener_db), yo: Usuario = Depends(usuario_actual)):
    filtros = [Simulacion.usuario_id == yo.id]
    if tipo in TIPOS_ALERTA:
        filtros.append(Alerta.tipo == tipo)
    if parcela_id:
        filtros.append(Sector.parcela_id == parcela_id)
    if sector_id:
        filtros.append(Sector.id == sector_id)
    if desde:
        filtros.append(Alerta.creada_en >= datetime.combine(desde, time.min))
    if hasta:
        filtros.append(Alerta.creada_en <= datetime.combine(hasta, time.max))
    if leida is not None:
        filtros.append(Alerta.leida_en.is_not(None) if leida else Alerta.leida_en.is_(None))
    q = _mis_alertas().where(*filtros)
    total = db.scalar(select(func.count()).select_from(q.subquery())) or 0
    filas = db.scalars(q.order_by(Alerta.id.desc()).offset((pagina - 1) * por_pagina).limit(por_pagina)).unique().all()
    return {"total": total, "pagina": pagina, "por_pagina": por_pagina, "filas": [S.alerta(a) for a in filas]}


@router.get("/alertas/resumen")
def resumen(db: Session = Depends(obtener_db), yo: Usuario = Depends(usuario_actual)):
    base = _mis_alertas().where(Simulacion.usuario_id == yo.id, Alerta.leida_en.is_(None))
    no_leidas = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    ultimas = db.scalars(base.order_by(Alerta.id.desc()).limit(8)).unique().all()
    return {"no_leidas": no_leidas, "ultimas": [S.alerta(a) for a in ultimas]}


@router.post("/alertas/leer-todas")
def leer_todas(db: Session = Depends(obtener_db), yo: Usuario = Depends(usuario_actual)):
    mias = select(Simulacion.id).where(Simulacion.usuario_id == yo.id)
    n = db.execute(update(Alerta).where(Alerta.simulacion_id.in_(mias), Alerta.leida_en.is_(None))
                   .values(leida_en=datetime.now())).rowcount
    db.commit()
    return {"marcadas": n}


@router.post("/alertas/{id_}/leer")
def leer(id_: int, db: Session = Depends(obtener_db), yo: Usuario = Depends(usuario_actual)):
    a = db.get(Alerta, id_)
    if not a or a.simulacion.usuario_id != yo.id:
        raise no_encontrado("la alerta")
    if not a.leida_en:
        a.leida_en = datetime.now()
        db.commit()
    return S.alerta(a)


# ---- Informes --------------------------------------------------------------
@router.post("/simulaciones/{id_}/informe")
def informe(id_: int, datos: E.InformePedido, request: Request, db: Session = Depends(obtener_db),
            yo: Usuario = Depends(requiere("informes.generar"))):
    s = simulacion_visible(db, id_, yo)
    if s.eto_mm is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Primero calcule la simulación.")
    secciones = {x for x in datos.secciones if x in gen.SECCIONES_VALIDAS}
    lecturas = db.scalars(select(Lectura).where(Lectura.simulacion_id == s.id, Lectura.minuto <= s.minuto_actual)
                          .order_by(Lectura.minuto)).all()
    titulo = f"Informe de riego · {s.sector.parcela.nombre} · {s.sector.nombre}"
    bloques = gen.contenido(s, list(lecturas), secciones, yo.nombre)
    if datos.formato == "pdf":
        archivo, tipo, ext = gen.a_pdf(bloques, titulo), "application/pdf", "pdf"
    else:
        archivo = gen.a_word(bloques, titulo)
        tipo, ext = "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx"
    db.add(Informe(simulacion_id=s.id, formato="PDF" if ext == "pdf" else "WORD",
                   secciones=",".join(sorted(secciones)), generado_por=yo.id))
    db.commit()
    bitacora.anotar("INFORME", yo.id, "simulacion", s.id, ext.upper(), ip_cliente(request))
    nombre = f"AgroAlert_informe_simulacion_{s.id}.{ext}"
    return Response(archivo, media_type=tipo, headers={"Content-Disposition": f'attachment; filename="{nombre}"'})


@router.get("/informes")
def historial(db: Session = Depends(obtener_db), yo: Usuario = Depends(usuario_actual)):
    filas = db.execute(select(Informe, Simulacion).join(Simulacion, Informe.simulacion_id == Simulacion.id)
                       .where(Informe.generado_por == yo.id).order_by(Informe.id.desc()).limit(30)).all()
    return [{"id": i.id, "formato": i.formato, "secciones": i.secciones, "generado_en": S.iso(i.generado_en),
             "simulacion_id": s.id, "parcela": s.sector.parcela.nombre, "sector": s.sector.nombre}
            for i, s in filas]


# ---- Tablero de inicio -----------------------------------------------------
@router.get("/tablero")
def tablero(db: Session = Depends(obtener_db), yo: Usuario = Depends(usuario_actual)):
    parcelas = db.scalars(select(Parcela).where(Parcela.usuario_id == yo.id).order_by(Parcela.nombre)).all()
    # La última simulación de cada uno de mis sectores, en una sola consulta
    ultimas_ids = (select(func.max(Simulacion.id)).where(Simulacion.usuario_id == yo.id)
                   .group_by(Simulacion.sector_id))
    ultimas = {s.sector_id: s for s in db.scalars(select(Simulacion).where(Simulacion.id.in_(ultimas_ids))).all()}
    conteo = dict(db.execute(select(Simulacion.estado, func.count()).where(Simulacion.usuario_id == yo.id)
                             .group_by(Simulacion.estado)).all())
    salida = []
    for p in parcelas:
        d = S.parcela(p, yo)
        for sec in d["sectores"]:
            u = ultimas.get(sec["id"])
            sec["ultima"] = None if not u else {
                "id": u.id, "estado": u.estado, "minuto_actual": u.minuto_actual, "minuto_fin": u.minuto_fin,
                "litros_necesarios": u.litros_necesarios, "reserva_tanque_l": u.reserva_tanque_l,
                "hora_inicio": S.iso(u.hora_inicio)}
        salida.append(d)
    return {"parcelas": salida, "conteo": conteo, "total": sum(conteo.values())}
