"""
AgroAlert - Formato JSON de lo que ENTRA a la API (F1, F9)
---------------------------------------------------------------------------
Pydantic revisa cada campo antes de que llegue al controlador. Si algo no
cumple, la API responde 422 con el error de cada campo en español (ver
main.py → errores_de_validacion).
"""
import re
from datetime import datetime
from typing import Annotated

from pydantic import AfterValidator, BaseModel, Field, field_validator, model_validator

from ..modelos.tablas import TIPOS_RIEGO


_PATRON_CORREO = re.compile(r"^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$")


def _correo(valor: str) -> str:
    valor = valor.strip().lower()
    if len(valor) > 150 or not _PATRON_CORREO.match(valor):
        raise ValueError("Escriba un correo válido.")
    return valor


# Correo revisado con una expresión sencilla (acepta dominios de prueba como
# agroalert.local, que el validador estricto de correos rechaza)
Correo = Annotated[str, AfterValidator(_correo)]


class Limpio(BaseModel):
    """Quita espacios sobrantes de todos los textos."""
    model_config = {"str_strip_whitespace": True}


# ---- Sesión ----------------------------------------------------------------
class Registro(Limpio):
    nombre: str = Field(min_length=3, max_length=100)
    correo: Correo
    clave: str = Field(min_length=8, max_length=72)


class Ingreso(Limpio):
    correo: Correo
    clave: str = Field(min_length=1, max_length=72)


class CambioClave(Limpio):
    clave_actual: str = Field(min_length=1, max_length=72)
    clave_nueva: str = Field(min_length=8, max_length=72)


class OlvideClave(Limpio):
    correo: Correo


class Restablecer(Limpio):
    codigo: str = Field(min_length=10, max_length=100)
    clave_nueva: str = Field(min_length=8, max_length=72)


# ---- Administración --------------------------------------------------------
class UsuarioEditar(Limpio):
    nombre: str | None = Field(default=None, min_length=3, max_length=100)
    rol_id: int | None = None
    activo: bool | None = None


class RolGuardar(Limpio):
    nombre: str = Field(min_length=3, max_length=60)
    descripcion: str | None = Field(default=None, max_length=255)
    por_defecto: bool = False
    permisos: list[str] = []


class ParametroGuardar(BaseModel):
    valor: str = Field(max_length=100)


# ---- Bibliotecas -----------------------------------------------------------
class EtapaGuardar(Limpio):
    nombre: str = Field(min_length=2, max_length=40)
    kc: float = Field(gt=0, le=2)
    dias: int = Field(ge=1, le=400)


class CultivoGuardar(Limpio):
    nombre: str = Field(min_length=2, max_length=60)
    humedad_ideal_pct: float = Field(gt=0, le=100)
    descripcion: str | None = Field(default=None, max_length=255)
    etapas: list[EtapaGuardar] = Field(min_length=1, max_length=8)


class ClimaGuardar(Limpio):
    nombre: str = Field(min_length=2, max_length=60)
    temp_max_c: float = Field(ge=-20, le=55)
    temp_min_c: float = Field(ge=-30, le=50)
    humedad_relativa_pct: float = Field(ge=1, le=100)
    lluvia_mm: float = Field(ge=0, le=500)
    horas_sol: float = Field(ge=0, le=24)
    descripcion: str | None = Field(default=None, max_length=255)

    @model_validator(mode="after")
    def minima_menor(self):
        if self.temp_min_c > self.temp_max_c:
            raise ValueError("temp_min_c|La temperatura mínima no puede ser mayor que la máxima.")
        return self


class SistemaGuardar(Limpio):
    nombre: str = Field(min_length=2, max_length=60)
    tipo: str
    eficiencia_pct: float = Field(ge=1, le=100)
    caudal_emisor_lh: float = Field(gt=0, le=100000)
    emisores_m2: float = Field(gt=0, le=100)
    descripcion: str | None = Field(default=None, max_length=255)

    @field_validator("tipo")
    @classmethod
    def tipo_valido(cls, v: str) -> str:
        if v not in TIPOS_RIEGO:
            raise ValueError("Escoja goteo, aspersión, microaspersión, pívot o gravedad.")
        return v


class ConexionSensor(Limpio):
    sensor_id: int
    pin: str = Field(min_length=1, max_length=30)


class MicroGuardar(Limpio):
    nombre: str = Field(min_length=2, max_length=60)
    chip: str = Field(min_length=2, max_length=40)
    voltaje_v: float = Field(gt=0, le=24)
    pines_analogicos: int = Field(ge=0, le=99)
    pines_digitales: int = Field(ge=0, le=99)
    frecuencia_lectura_s: int = Field(ge=1, le=3600)
    descripcion: str | None = Field(default=None, max_length=255)
    sensores: list[ConexionSensor] = []


# ---- Parcelas --------------------------------------------------------------
class ParcelaGuardar(Limpio):
    nombre: str = Field(min_length=2, max_length=80)
    area_m2: float = Field(gt=0, le=10_000_000)
    tipo_suelo_id: int
    ubicacion: str | None = Field(default=None, max_length=120)
    tanque_capacidad_l: float = Field(default=1000, gt=0, le=100_000_000)


class TanqueCambio(BaseModel):
    """llenar: hasta la capacidad · agregar: suma litros · fijar: deja el nivel en esos litros"""
    accion: str = Field(pattern="^(llenar|agregar|fijar)$")
    litros: float | None = Field(default=None, ge=0, le=100_000_000)


class SectorGuardar(Limpio):
    nombre: str = Field(min_length=1, max_length=40)
    area_m2: float = Field(gt=0, le=10_000_000)
    cultivo_etapa_id: int
    sistema_riego_id: int
    valvula: str = Field(min_length=1, max_length=40)
    orden: int = Field(default=1, ge=1, le=99)


# ---- Simulación ------------------------------------------------------------
class SimulacionCrear(BaseModel):
    sector_id: int
    clima_id: int
    sistema_riego_id: int
    microcontrolador_id: int
    hora_inicio: datetime
    # El agua sale del tanque de la parcela: lo que llegue aquí se ignora


class Previsualizar(BaseModel):
    sector_id: int
    clima_id: int
    sistema_riego_id: int
    hora_inicio: datetime | None = None


class Avance(BaseModel):
    minuto: int = Field(ge=0)


class Comparar(BaseModel):
    sector_id: int
    clima_id: int
    sistemas: list[int] = Field(min_length=2, max_length=10)
    reserva_tanque_l: float | None = Field(default=None, gt=0, le=100_000_000)   # sin valor: lo que hay en el tanque
    hora_inicio: datetime | None = None


class InformePedido(BaseModel):
    formato: str = Field(pattern="^(pdf|word)$")
    secciones: list[str] = ["graficas", "alertas", "lecturas"]
