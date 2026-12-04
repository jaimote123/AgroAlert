"""
AgroAlert - Motor de cálculo de riego (F6 y F10)
---------------------------------------------------------------------------
Funciones puras: reciben números y devuelven números. No tocan la base de
datos, así se pueden probar a mano o contra el mismo cálculo en Excel (F20).

1) ETo, evapotranspiración de referencia (mm/día), con uno de dos métodos:
   * "penman": FAO-56 Penman-Monteith (Allen et al., 1998, ecuación 6). Usa
     las temperaturas, la humedad relativa, las horas de sol, el viento, la
     altitud, la latitud y el día del año.
   * "hargreaves": Hargreaves-Samani (FAO-56, ecuación 52). Solo usa
     temperaturas y radiación extraterrestre; sirve para comparar.

2) Riego del sector:
     ETc   = ETo × Kc                          necesidad del cultivo (mm)
     Pe    = lluvia × % de lluvia efectiva     lluvia que sí aprovecha
     neto  = máx(ETc − Pe, 0) × déficit        lo que falta (mm)
             déficit = qué parte de la humedad ideal le falta hoy al suelo
             (1 = el suelo está "seco", como si no se hubiera regado en un
             día; 0 = ya está en la humedad ideal). Ver servicios/campo.py.
     bruto = neto ÷ (eficiencia / 100)         lo que hay que echar (mm)
     litros = bruto × área                     1 mm sobre 1 m² = 1 litro
     caudal total (L/h) = caudal del emisor × emisores por m² × área
     duración (min) = litros ÷ caudal total × 60
     alcanza = reserva del tanque ≥ litros
"""
import math
from dataclasses import asdict, dataclass

SIGMA = 4.903e-9  # constante de Stefan-Boltzmann, MJ K⁻⁴ m⁻² día⁻¹


# ---------------------------------------------------------------------------
#  1. ETo
# ---------------------------------------------------------------------------
def presion_vapor_saturacion(t: float) -> float:
    """e°(T) en kPa (FAO-56 ec. 11)."""
    return 0.6108 * math.exp(17.27 * t / (t + 237.3))


def radiacion_extraterrestre(latitud_grados: float, dia_anio: int) -> tuple[float, float]:
    """Ra (MJ m⁻² día⁻¹) y N, horas de sol posibles (FAO-56 ec. 21-25 y 34)."""
    phi = math.radians(latitud_grados)
    dr = 1 + 0.033 * math.cos(2 * math.pi * dia_anio / 365)
    delta = 0.409 * math.sin(2 * math.pi * dia_anio / 365 - 1.39)
    ws = math.acos(max(-1.0, min(1.0, -math.tan(phi) * math.tan(delta))))
    ra = (24 * 60 / math.pi) * 0.0820 * dr * (
        ws * math.sin(phi) * math.sin(delta) + math.cos(phi) * math.cos(delta) * math.sin(ws))
    return ra, 24 / math.pi * ws


def eto_penman(tmax: float, tmin: float, hr: float, horas_sol: float, latitud: float,
               altitud: float, viento: float, dia_anio: int) -> float:
    tmed = (tmax + tmin) / 2
    presion = 101.3 * ((293 - 0.0065 * altitud) / 293) ** 5.26          # ec. 7
    gamma = 0.000665 * presion                                          # ec. 8
    pendiente = 4098 * presion_vapor_saturacion(tmed) / (tmed + 237.3) ** 2  # ec. 13
    es = (presion_vapor_saturacion(tmax) + presion_vapor_saturacion(tmin)) / 2
    ea = hr / 100 * es                                                  # ec. 19 (HR media)
    ra, n_max = radiacion_extraterrestre(latitud, dia_anio)
    n = min(horas_sol, n_max)
    rs = (0.25 + 0.50 * n / n_max) * ra                                 # ec. 35 (Ångström)
    rso = (0.75 + 2e-5 * altitud) * ra                                  # ec. 37
    rns = 0.77 * rs                                                     # ec. 38 (albedo 0,23)
    rnl = (SIGMA * ((tmax + 273.16) ** 4 + (tmin + 273.16) ** 4) / 2
           * (0.34 - 0.14 * math.sqrt(ea)) * (1.35 * min(rs / rso, 1.0) - 0.35))  # ec. 39
    rn = rns - rnl
    eto = ((0.408 * pendiente * rn + gamma * 900 / (tmed + 273) * viento * (es - ea))
           / (pendiente + gamma * (1 + 0.34 * viento)))
    return max(eto, 0.0)


def eto_hargreaves(tmax: float, tmin: float, latitud: float, dia_anio: int) -> float:
    ra, _ = radiacion_extraterrestre(latitud, dia_anio)
    tmed = (tmax + tmin) / 2
    return max(0.0023 * (tmed + 17.8) * math.sqrt(max(tmax - tmin, 0)) * 0.408 * ra, 0.0)


def calcular_eto(metodo: str, *, tmax: float, tmin: float, hr: float, horas_sol: float,
                 latitud: float, altitud: float, viento: float, dia_anio: int) -> float:
    if metodo == "hargreaves":
        return eto_hargreaves(tmax, tmin, latitud, dia_anio)
    return eto_penman(tmax, tmin, hr, horas_sol, latitud, altitud, viento, dia_anio)


# ---------------------------------------------------------------------------
#  2. Riego
# ---------------------------------------------------------------------------
@dataclass
class ResultadoRiego:
    eto_mm: float
    kc: float
    etc_mm: float
    lluvia_efectiva_mm: float
    riego_neto_mm: float
    riego_bruto_mm: float
    litros_necesarios: float
    caudal_total_lh: float
    duracion_min: float
    reserva_l: float
    alcanza_reserva: bool
    minutos_hasta_vaciar: float | None   # None si el tanque alcanza
    deficit_pct: float = 100.0           # parte del riego del día que de verdad hace falta

    def como_dict(self) -> dict:
        return asdict(self)


def calcular_riego(*, eto: float, kc: float, lluvia_mm: float, lluvia_efectiva_pct: float,
                   eficiencia_pct: float, caudal_emisor_lh: float, emisores_m2: float,
                   area_m2: float, reserva_l: float, deficit: float = 1.0) -> ResultadoRiego:
    if area_m2 <= 0:
        raise ValueError("El área debe ser mayor que cero.")
    if not 1 <= eficiencia_pct <= 100:
        raise ValueError("La eficiencia debe estar entre 1 y 100 %.")
    etc = eto * kc
    pe = lluvia_mm * lluvia_efectiva_pct / 100
    neto = max(etc - pe, 0.0) * max(deficit, 0.0)
    bruto = neto / (eficiencia_pct / 100)
    litros = bruto * area_m2
    caudal_total = caudal_emisor_lh * emisores_m2 * area_m2
    if caudal_total <= 0:
        raise ValueError("El caudal del sistema de riego debe ser mayor que cero.")
    duracion = litros / caudal_total * 60
    alcanza = reserva_l >= litros
    vaciar = None if alcanza else reserva_l / caudal_total * 60
    return ResultadoRiego(
        eto_mm=round(eto, 3), kc=kc, etc_mm=round(etc, 3), lluvia_efectiva_mm=round(pe, 3),
        riego_neto_mm=round(neto, 3), riego_bruto_mm=round(bruto, 3),
        litros_necesarios=round(litros, 2), caudal_total_lh=round(caudal_total, 2),
        duracion_min=round(duracion, 2), reserva_l=reserva_l, alcanza_reserva=alcanza,
        minutos_hasta_vaciar=None if vaciar is None else round(vaciar, 2),
        deficit_pct=round(max(deficit, 0.0) * 100, 2))
