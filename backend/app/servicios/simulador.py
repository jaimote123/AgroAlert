"""
AgroAlert - Simulación del riego en el tiempo y sensores simulados (F8, F11, F12)
---------------------------------------------------------------------------
Con el resultado del cálculo arma la película del riego, paso a paso:

* tanque:       baja al ritmo del caudal total hasta que termina el riego o se vacía.
                Arranca con el agua que de verdad tiene el tanque de la parcela.
* humedad:      sube desde la humedad real del suelo hasta la ideal del cultivo
                en la misma proporción en que llega el agua (si el agua no
                alcanza, se queda a mitad de camino).
* temperatura:  sigue la curva del día entre la mínima y la máxima del clima,
                con el pico a las 3 p. m.
* caudal:       el caudal total en L/min mientras hay agua; 0 cuando se acaba.

A cada lectura se le suma un poco de "ruido" para que parezca un sensor de
verdad. El ruido sale de un generador con semilla = id de la simulación: la
misma simulación da siempre las mismas lecturas (se puede repetir en la
sustentación y en las pruebas).

Si la placa no tiene uno de los sensores, esa lectura queda vacía (None).

También dice en qué minuto sale cada alerta:
  TANQUE_BAJO      el tanque pasa por debajo del umbral (20 % de su capacidad por
                   defecto); si ya arranca por debajo, sale en el minuto 0
  AGUA_AGOTADA     el tanque se vacía antes de terminar
  RIEGO_TERMINADO  se cumple la duración calculada
"""
import math
import random
from dataclasses import dataclass
from datetime import datetime, timedelta

from .calculo import ResultadoRiego
from .formato import numero

MAX_PASOS = 1440  # si el riego dura más de un día, los pasos se agrupan para no llenar la base


@dataclass
class Paso:
    minuto: int
    litros_usados: float
    nivel_tanque_l: float | None
    humedad_suelo_pct: float | None
    temperatura_c: float | None
    caudal_lmin: float | None


@dataclass
class AlertaProgramada:
    tipo: str
    minuto: int
    mensaje: str


@dataclass
class Pelicula:
    minuto_fin: int
    estado_final: str            # TERMINADA o AGUA_AGOTADA
    pasos: list[Paso]
    alertas: list[AlertaProgramada]


def temperatura_hora(hora_decimal: float, tmin: float, tmax: float) -> float:
    """Curva seno con el mínimo a las 3 a. m. y el máximo a las 3 p. m."""
    media, amplitud = (tmax + tmin) / 2, (tmax - tmin) / 2
    return media + amplitud * math.sin(2 * math.pi * (hora_decimal - 9) / 24)


def formato_duracion(minutos: float) -> str:
    minutos = int(round(minutos))
    h, m = divmod(minutos, 60)
    return f"{h} h {m} min" if h else f"{m} min"


def armar_pelicula(*, simulacion_id: int, resultado: ResultadoRiego, hora_inicio: datetime,
                   humedad_inicial: float, humedad_ideal: float, tmin: float, tmax: float,
                   umbral_pct: float, sensores: set[str], sector: str,
                   capacidad_l: float | None = None) -> Pelicula:
    rnd = random.Random(simulacion_id)
    litros = resultado.litros_necesarios
    reserva = resultado.reserva_l
    caudal_lmin = resultado.caudal_total_lh / 60

    # ¿Hasta qué minuto va la película?
    if litros <= 0:
        fin, estado = 0, "TERMINADA"
    elif resultado.alcanza_reserva:
        fin, estado = max(1, math.ceil(resultado.duracion_min)), "TERMINADA"
    else:
        fin, estado = max(1, math.ceil(resultado.minutos_hasta_vaciar or 0)), "AGUA_AGOTADA"
    limite_litros = min(litros, reserva)

    def usados_en(minuto: float) -> float:
        return min(caudal_lmin * minuto, limite_litros)

    paso_min = max(1, math.ceil(fin / MAX_PASOS))
    minutos = list(range(0, fin, paso_min)) + [fin]

    pasos: list[Paso] = []
    for m in minutos:
        usados = usados_en(m)
        avance = usados / litros if litros > 0 else 0.0
        hora = hora_inicio + timedelta(minutes=m)
        meta = max(humedad_ideal, humedad_inicial)   # si ya está húmedo, el agua no lo seca
        humedad = humedad_inicial + (meta - humedad_inicial) * avance + rnd.uniform(-0.6, 0.6)
        temp = temperatura_hora(hora.hour + hora.minute / 60, tmin, tmax) + rnd.uniform(-0.3, 0.3)
        # mientras no se llegue al final está saliendo agua; en el último paso ya no
        caudal = caudal_lmin * (1 + rnd.uniform(-0.02, 0.02)) if m < fin else 0.0
        pasos.append(Paso(
            minuto=m,
            litros_usados=round(usados, 2),
            nivel_tanque_l=round(max(reserva - usados, 0), 2) if "nivel_tanque" in sensores else None,
            humedad_suelo_pct=round(min(max(humedad, 0), 100), 2) if "humedad_suelo" in sensores else None,
            temperatura_c=round(temp, 1) if "temperatura" in sensores else None,
            caudal_lmin=round(caudal, 2) if "caudal" in sensores else None,
        ))

    alertas = programar_alertas(litros=litros, reserva=reserva, caudal_lmin=caudal_lmin,
                                umbral_pct=umbral_pct, fin=fin, duracion_min=resultado.duracion_min,
                                sector=sector, capacidad_l=capacidad_l,
                                suelo_humedo=resultado.deficit_pct <= 0)
    return Pelicula(minuto_fin=fin, estado_final=estado, pasos=pasos, alertas=alertas)


def programar_alertas(*, litros: float, reserva: float, caudal_lmin: float, umbral_pct: float,
                      fin: int, duracion_min: float, sector: str, capacidad_l: float | None = None,
                      suelo_humedo: bool = False) -> list[AlertaProgramada]:
    """En qué minuto sale cada alerta. Se usa al armar la película y al avanzar
    la reproducción (con la foto del cálculo guardada en la simulación).

    El umbral es sobre la capacidad del tanque (las simulaciones viejas, sin
    capacidad guardada, lo toman sobre la reserva con la que arrancaron)."""
    alertas: list[AlertaProgramada] = []
    limite_litros = min(litros, reserva)
    capacidad = capacidad_l or reserva
    nivel_umbral = capacidad * umbral_pct / 100        # litros que quedan cuando se cruza el umbral
    litros_umbral = reserva - nivel_umbral             # litros usados cuando el tanque cruza el umbral
    if litros > 0 and litros_umbral <= 0:
        alertas.append(AlertaProgramada(
            "TANQUE_BAJO", 0,
            f"{sector}: el tanque arrancó por debajo del {numero(umbral_pct)} % (solo hay {numero(reserva)} L). Llénelo pronto."))
    elif 0 < litros_umbral < limite_litros and caudal_lmin > 0:
        m_bajo = math.ceil(litros_umbral / caudal_lmin)
        if m_bajo < fin:
            alertas.append(AlertaProgramada(
                "TANQUE_BAJO", m_bajo,
                f"{sector}: el tanque bajó del {numero(umbral_pct)} % (quedan {numero(nivel_umbral)} L)."))
    if litros <= 0:
        motivo = ("el suelo ya tiene la humedad que necesita el cultivo" if suelo_humedo
                  else "la lluvia cubre lo que pide el cultivo")
        alertas.append(AlertaProgramada("RIEGO_TERMINADO", 0, f"{sector}: no hace falta regar ahora; {motivo}."))
    elif reserva < litros:
        alertas.append(AlertaProgramada(
            "AGUA_AGOTADA", fin,
            f"{sector}: ¡se acabó el agua! Faltaron {numero(litros - reserva)} L para terminar el riego."))
    else:
        alertas.append(AlertaProgramada(
            "RIEGO_TERMINADO", fin,
            f"{sector}: ¡el riego ha terminado! Se usaron {numero(litros)} L en {formato_duracion(duracion_min)}."))
    return alertas
