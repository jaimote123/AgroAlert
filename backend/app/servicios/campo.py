"""
AgroAlert - Estado real del campo: el tanque de la parcela y la humedad de cada sector
---------------------------------------------------------------------------
Las simulaciones ya no son independientes: lo que pasa en una queda guardado
y la siguiente arranca desde ahí, como en una finca de verdad.

TANQUE (uno por parcela, lo comparten sus sectores)
  * Al regar, el tanque baja con el agua que va saliendo (minuto a minuto).
  * No se llena solo: el usuario lo llena o le agrega agua.
  * Si está vacío no se puede regar.

HUMEDAD DEL SUELO (una por sector)
  * Un sector que nunca se ha regado tiene la "humedad base" (parámetro
    humedad_inicial_pct, 35 % por defecto).
  * Al regar, la humedad sube hacia la ideal del cultivo en la misma
    proporción en que llega el agua, y queda guardada en el sector.
  * Después el cultivo la va consumiendo: el riego de un día lleva el suelo
    de la base a la ideal, así que en un día sin agua vuelve a bajar esos
    mismos puntos (si la lluvia cubre lo que pide el cultivo, no baja).
    Nunca baja de HUMEDAD_MINIMA_PCT.

CUÁNTO HAY QUE REGAR
  déficit = (ideal − humedad actual) ÷ (ideal − base)
    0      el suelo ya está en la ideal: no hace falta regar
    1      el suelo está en la base: el riego completo del día
    > 1    el suelo está más seco que la base: hace falta más agua
  El cálculo (calculo.py) multiplica el riego neto por este déficit.
"""
from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..modelos.tablas import Parcela, Sector, Simulacion

HUMEDAD_MINIMA_PCT = 15.0   # más seco que esto el cultivo ya está marchito
RIEGO_ACTIVO = ("EN_CURSO", "PAUSADA")


# ---------------------------------------------------------------------------
#  Humedad del suelo
# ---------------------------------------------------------------------------
def humedad_sector(sector: Sector, cuando: datetime) -> float | None:
    """La humedad del sector en ese momento, contando lo que se ha secado
    desde el último riego. None si nunca se ha regado."""
    if sector.humedad_pct is None:
        return None
    h = float(sector.humedad_pct)
    if not sector.humedad_en or cuando <= sector.humedad_en:
        return h
    dias = (cuando - sector.humedad_en).total_seconds() / 86400
    seca = h - (sector.perdida_pct_dia or 0) * dias
    return round(max(seca, min(HUMEDAD_MINIMA_PCT, h)), 2)


def humedad_para_calculo(sector: Sector, cuando: datetime, base: float) -> float:
    h = humedad_sector(sector, cuando)
    return base if h is None else h


def deficit(humedad: float, ideal: float, base: float) -> float:
    if humedad >= ideal:
        return 0.0
    return (ideal - humedad) / max(ideal - base, 5.0)


def perdida_por_dia(ideal: float, base: float, etc_mm: float, lluvia_efectiva_mm: float) -> float:
    """Puntos de humedad que pierde el suelo por día con ese clima."""
    return round(max(ideal - base, 0.0), 2) if etc_mm > lluvia_efectiva_mm else 0.0


def guardar_humedad(sector: Sector, humedad: float, cuando: datetime, perdida_dia: float) -> None:
    sector.humedad_pct = round(min(max(humedad, 0.0), 100.0), 2)
    sector.humedad_en = cuando
    sector.perdida_pct_dia = perdida_dia


# ---------------------------------------------------------------------------
#  Tanque
# ---------------------------------------------------------------------------
def riego_activo(db: Session, parcela_id: int, excepto_id: int | None = None) -> Simulacion | None:
    """El riego que está corriendo (o en pausa) en la parcela, si hay alguno."""
    q = (select(Simulacion).join(Sector, Simulacion.sector_id == Sector.id)
         .where(Sector.parcela_id == parcela_id, Simulacion.estado.in_(RIEGO_ACTIVO)))
    if excepto_id:
        q = q.where(Simulacion.id != excepto_id)
    return db.scalars(q.limit(1)).first()


def litros_usados(sim: Simulacion, minuto: float) -> float:
    """Litros que han salido del tanque hasta ese minuto del riego."""
    litros = sim.litros_necesarios or 0
    if litros <= 0:
        return 0.0
    caudal_lmin = (sim.caudal_total_lh or 0) / 60
    return min(caudal_lmin * minuto, litros, sim.reserva_tanque_l)


def aplicar_avance(sim: Simulacion, minuto_antes: int, minuto_ahora: int, base: float) -> None:
    """Pasa al campo lo que ocurrió entre dos minutos del riego: descuenta el
    agua del tanque y sube la humedad del sector."""
    if minuto_ahora < minuto_antes:
        return
    parcela: Parcela = sim.sector.parcela
    gastado = litros_usados(sim, minuto_ahora) - litros_usados(sim, minuto_antes)
    parcela.tanque_nivel_l = round(max(parcela.tanque_nivel_l - gastado, 0.0), 2)

    ideal = sim.sector.etapa.cultivo.humedad_ideal_pct
    inicial = sim.humedad_inicial_pct if sim.humedad_inicial_pct is not None else base
    litros = sim.litros_necesarios or 0
    avance = litros_usados(sim, minuto_ahora) / litros if litros > 0 else 0.0
    humedad = inicial + (ideal - inicial) * avance if ideal > inicial else inicial
    guardar_humedad(sim.sector, humedad, sim.hora_inicio + timedelta(minutes=minuto_ahora),
                    perdida_por_dia(ideal, base, sim.etc_mm or 0, sim.lluvia_efectiva_mm or 0))
