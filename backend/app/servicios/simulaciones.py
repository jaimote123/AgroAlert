"""
AgroAlert - Ciclo de vida de una simulación (F9 a F12)
---------------------------------------------------------------------------
    PENDIENTE ──calcular──> CALCULADA ──iniciar──> EN_CURSO <──> PAUSADA
                                                       │
                     avanzar hasta el final ───────────┼──> TERMINADA
                     se vacía el tanque ───────────────┼──> AGUA_AGOTADA
                     el usuario la detiene ────────────┴──> DETENIDA

* calcular:  hace el cálculo con el agua que HAY en el tanque de la parcela y
             la humedad que TIENE el suelo del sector (servicios/campo.py),
             guarda la "foto" en la simulación y todos los pasos (lecturas).
* iniciar:   si mientras tanto cambió el tanque o la humedad (otro riego, se
             llenó el tanque, pasó el tiempo), recalcula antes de arrancar.
             En una parcela solo puede haber un riego andando a la vez.
* avanzar:   el frontend reproduce la película y le va diciendo al backend en
             qué minuto va. El backend mueve minuto_actual, descuenta el agua
             del tanque, sube la humedad del sector y crea las alertas cuyo
             minuto ya se alcanzó (cada tipo una sola vez).
* detener:   corta la película: borra los pasos que no alcanzaron a pasar. El
             agua que ya salió no vuelve al tanque.
"""
from datetime import datetime

from fastapi import HTTPException, status
from sqlalchemy import delete, insert
from sqlalchemy.orm import Session

from ..modelos.tablas import (ESTADOS_FINALES, Alerta, Clima, Lectura, Sector,
                              Simulacion, SistemaRiego)
from . import campo, parametros
from .calculo import ResultadoRiego, calcular_eto, calcular_riego
from .simulador import armar_pelicula, programar_alertas


def nombre_sector(sector: Sector) -> str:
    return f"{sector.parcela.nombre} · {sector.nombre}"


def eto_de_clima(db: Session, clima: Clima, fecha: datetime, valores: dict | None = None) -> float:
    p = valores or parametros.todos(db)
    return calcular_eto(
        str(p["metodo_eto"]), tmax=clima.temp_max_c, tmin=clima.temp_min_c,
        hr=clima.humedad_relativa_pct, horas_sol=clima.horas_sol,
        latitud=float(p["latitud_grados"]), altitud=float(p["altitud_m"]),
        viento=float(p["viento_m_s"]), dia_anio=fecha.timetuple().tm_yday)


def humedad_actual(sector: Sector, fecha: datetime, valores: dict) -> float:
    return campo.humedad_para_calculo(sector, fecha, float(valores["humedad_inicial_pct"]))


def resultado_para(db: Session, *, sector: Sector, clima: Clima, sistema: SistemaRiego,
                   reserva_l: float, fecha: datetime, valores: dict | None = None,
                   humedad: float | None = None) -> ResultadoRiego:
    """El cálculo F10 con los datos de la base. Lo usan calcular, previsualizar y comparar.

    Sin humedad se usa la que tiene el sector en esa fecha (la real)."""
    p = valores or parametros.todos(db)
    if humedad is None:
        humedad = humedad_actual(sector, fecha, p)
    falta = campo.deficit(humedad, sector.etapa.cultivo.humedad_ideal_pct, float(p["humedad_inicial_pct"]))
    try:
        return calcular_riego(
            eto=eto_de_clima(db, clima, fecha, p), kc=sector.etapa.kc,
            lluvia_mm=clima.lluvia_mm, lluvia_efectiva_pct=float(p["lluvia_efectiva_pct"]),
            eficiencia_pct=sistema.eficiencia_pct, caudal_emisor_lh=sistema.caudal_emisor_lh,
            emisores_m2=sistema.emisores_m2, area_m2=sector.area_m2, reserva_l=reserva_l, deficit=falta)
    except ValueError as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(e))


def exigir_agua(sector: Sector) -> float:
    nivel = sector.parcela.tanque_nivel_l
    if nivel <= 0:
        raise HTTPException(status.HTTP_409_CONFLICT,
                            f"El tanque de {sector.parcela.nombre} está vacío. Llénelo antes de regar.")
    return nivel


def calcular(db: Session, sim: Simulacion) -> Simulacion:
    if sim.estado not in ("PENDIENTE", "CALCULADA"):
        raise HTTPException(status.HTTP_409_CONFLICT,
                            "Esta simulación ya empezó. Use «Repetir» para correrla otra vez.")
    p = parametros.todos(db)
    # Se riega con el agua que hay hoy en el tanque y desde la humedad que tiene el suelo
    sim.reserva_tanque_l = exigir_agua(sim.sector)
    capacidad = sim.sector.parcela.tanque_capacidad_l
    humedad_ini = humedad_actual(sim.sector, sim.hora_inicio, p)
    res = resultado_para(db, sector=sim.sector, clima=sim.clima, sistema=sim.sistema,
                         reserva_l=sim.reserva_tanque_l, fecha=sim.hora_inicio, valores=p, humedad=humedad_ini)
    umbral = float(p["umbral_tanque_bajo_pct"])
    peli = armar_pelicula(
        simulacion_id=sim.id, resultado=res, hora_inicio=sim.hora_inicio,
        humedad_inicial=humedad_ini, humedad_ideal=sim.sector.etapa.cultivo.humedad_ideal_pct,
        tmin=sim.clima.temp_min_c, tmax=sim.clima.temp_max_c, umbral_pct=umbral,
        sensores=sim.micro.codigos_sensores, sector=nombre_sector(sim.sector), capacidad_l=capacidad)

    # Foto del cálculo
    for campo in ("eto_mm", "kc", "etc_mm", "lluvia_efectiva_mm", "riego_neto_mm", "riego_bruto_mm",
                  "litros_necesarios", "caudal_total_lh", "duracion_min"):
        setattr(sim, campo, getattr(res, campo))
    sim.minuto_fin = peli.minuto_fin
    sim.humedad_inicial_pct = humedad_ini
    sim.deficit_pct = res.deficit_pct
    sim.tanque_capacidad_l = capacidad
    sim.umbral_tanque_pct = umbral
    sim.lluvia_efectiva_pct = float(p["lluvia_efectiva_pct"])
    sim.metodo_eto = str(p["metodo_eto"])
    sim.estado, sim.minuto_actual, sim.calculada_en = "CALCULADA", 0, datetime.now()

    # Si se recalcula, se reemplazan los pasos y las alertas anteriores
    db.execute(delete(Lectura).where(Lectura.simulacion_id == sim.id))
    db.execute(delete(Alerta).where(Alerta.simulacion_id == sim.id))
    db.execute(insert(Lectura), [{"simulacion_id": sim.id, **paso.__dict__} for paso in peli.pasos])
    db.commit()
    db.refresh(sim)
    return sim


def _desactualizada(db: Session, sim: Simulacion) -> bool:
    """¿Cambió el tanque o la humedad del suelo desde que se calculó?"""
    p = parametros.todos(db)
    return (abs(sim.sector.parcela.tanque_nivel_l - sim.reserva_tanque_l) > 0.01
            or sim.tanque_capacidad_l != sim.sector.parcela.tanque_capacidad_l
            or abs(humedad_actual(sim.sector, sim.hora_inicio, p) - (sim.humedad_inicial_pct or 0)) > 0.05)


def iniciar(db: Session, sim: Simulacion) -> list[Alerta]:
    if sim.estado == "PENDIENTE":
        raise HTTPException(status.HTTP_409_CONFLICT, "Primero calcule el riego.")
    if sim.estado in ESTADOS_FINALES:
        raise HTTPException(status.HTTP_409_CONFLICT, "Esta simulación ya terminó.")
    otro = campo.riego_activo(db, sim.sector.parcela_id, excepto_id=sim.id)
    if otro:
        raise HTTPException(status.HTTP_409_CONFLICT,
                            f"Ya hay un riego {'en pausa' if otro.estado == 'PAUSADA' else 'andando'} en "
                            f"{otro.sector.nombre} (simulación n.º {otro.id}). Los sectores comparten el tanque: "
                            "termine o detenga ese riego antes de abrir otra válvula.")
    if sim.estado == "CALCULADA" and _desactualizada(db, sim):
        calcular(db, sim)
    sim.estado = "EN_CURSO"
    db.commit()
    # Un riego de 0 minutos (la lluvia alcanzó) termina apenas arranca
    return avanzar(db, sim, 0) if sim.minuto_fin == 0 else []


def pausar(db: Session, sim: Simulacion) -> None:
    if sim.estado != "EN_CURSO":
        raise HTTPException(status.HTTP_409_CONFLICT, "Solo se pausa una simulación en curso.")
    sim.estado = "PAUSADA"
    db.commit()


def avanzar(db: Session, sim: Simulacion, minuto: int) -> list[Alerta]:
    """Mueve la reproducción y devuelve las alertas NUEVAS que salieron."""
    if sim.estado != "EN_CURSO":
        raise HTTPException(status.HTTP_409_CONFLICT, "La simulación no está en curso.")
    fin = sim.minuto_fin or 0
    antes = sim.minuto_actual
    sim.minuto_actual = max(sim.minuto_actual, min(int(minuto), fin))
    # Lo que pasó en ese rato queda en el campo: menos agua en el tanque, más humedad en el suelo
    campo.aplicar_avance(sim, antes, sim.minuto_actual, float(parametros.leer(db, "humedad_inicial_pct")))

    ya = {a.tipo for a in sim.alertas}
    nuevas: list[Alerta] = []
    for prog in programar_alertas(
            litros=sim.litros_necesarios or 0, reserva=sim.reserva_tanque_l,
            caudal_lmin=(sim.caudal_total_lh or 0) / 60, umbral_pct=sim.umbral_tanque_pct or 20,
            fin=fin, duracion_min=sim.duracion_min or 0, sector=nombre_sector(sim.sector),
            capacidad_l=sim.tanque_capacidad_l, suelo_humedo=sim.deficit_pct is not None and sim.deficit_pct <= 0):
        if prog.minuto <= sim.minuto_actual and prog.tipo not in ya:
            alerta = Alerta(simulacion_id=sim.id, tipo=prog.tipo, minuto=prog.minuto, mensaje=prog.mensaje)
            db.add(alerta)
            nuevas.append(alerta)

    if sim.minuto_actual >= fin:
        sim.estado = "AGUA_AGOTADA" if sim.reserva_tanque_l < (sim.litros_necesarios or 0) else "TERMINADA"
        sim.finalizada_en = datetime.now()
    db.commit()
    for a in nuevas:
        db.refresh(a)
    return nuevas


def detener(db: Session, sim: Simulacion) -> None:
    if sim.estado not in ("EN_CURSO", "PAUSADA", "CALCULADA"):
        raise HTTPException(status.HTTP_409_CONFLICT, "Esta simulación no se puede detener.")
    sim.estado, sim.finalizada_en = "DETENIDA", datetime.now()
    db.execute(delete(Lectura).where(Lectura.simulacion_id == sim.id, Lectura.minuto > sim.minuto_actual))
    db.commit()
