"""
AgroAlert - MODELO (la M de MVC)
---------------------------------------------------------------------------
Cada clase es una tabla de basedatos/agroalert.sql. Aquí NO hay reglas del
negocio: solo cómo están guardados los datos y cómo se relacionan. Las reglas
están en servicios/ y las rutas de la API en controladores/.

Si cambia una tabla en el .sql, hay que cambiarla también aquí (y al revés).
Los números decimales se leen como float (asdecimal=False) para no andar
convirtiendo Decimal en cada cálculo.
"""
from datetime import datetime

from sqlalchemy import (Boolean, DateTime, Enum, ForeignKey, Integer, Numeric,
                        String, func)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..nucleo.basedatos import Base


def Dec(p: int, s: int) -> Numeric:
    return Numeric(p, s, asdecimal=False)


# ---------------------------------------------------------------------------
#  Seguridad
# ---------------------------------------------------------------------------
class Permiso(Base):
    __tablename__ = "permisos"
    codigo: Mapped[str] = mapped_column(String(40), primary_key=True)
    nombre: Mapped[str] = mapped_column(String(80))
    grupo: Mapped[str] = mapped_column(String(40))
    descripcion: Mapped[str] = mapped_column(String(255))


class RolPermiso(Base):
    __tablename__ = "rol_permisos"
    rol_id: Mapped[int] = mapped_column(ForeignKey("roles.id", ondelete="CASCADE"), primary_key=True)
    permiso_codigo: Mapped[str] = mapped_column(ForeignKey("permisos.codigo", ondelete="CASCADE"), primary_key=True)


class Rol(Base):
    __tablename__ = "roles"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    nombre: Mapped[str] = mapped_column(String(60), unique=True)
    descripcion: Mapped[str | None] = mapped_column(String(255))
    por_defecto: Mapped[bool] = mapped_column(Boolean, default=False)
    creado_en: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    permisos: Mapped[list[RolPermiso]] = relationship(cascade="all, delete-orphan", lazy="selectin")

    @property
    def codigos(self) -> set[str]:
        return {p.permiso_codigo for p in self.permisos}


class Usuario(Base):
    __tablename__ = "usuarios"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    nombre: Mapped[str] = mapped_column(String(100))
    correo: Mapped[str] = mapped_column(String(150), unique=True)
    clave_hash: Mapped[str] = mapped_column(String(100))
    rol_id: Mapped[int] = mapped_column(ForeignKey("roles.id"))
    activo: Mapped[bool] = mapped_column(Boolean, default=True)
    creado_en: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    ultimo_ingreso: Mapped[datetime | None] = mapped_column(DateTime)

    rol: Mapped[Rol] = relationship(lazy="joined")

    def puede(self, permiso: str) -> bool:
        return permiso in self.rol.codigos


class TokenRestablecer(Base):
    __tablename__ = "tokens_restablecer"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuarios.id", ondelete="CASCADE"))
    codigo_hash: Mapped[str] = mapped_column(String(64), unique=True)
    vence_en: Mapped[datetime] = mapped_column(DateTime)
    usado_en: Mapped[datetime | None] = mapped_column(DateTime)
    creado_en: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


# ---------------------------------------------------------------------------
#  Parámetros y bitácora
# ---------------------------------------------------------------------------
class Parametro(Base):
    __tablename__ = "parametros"
    clave: Mapped[str] = mapped_column(String(50), primary_key=True)
    valor: Mapped[str] = mapped_column(String(100))
    tipo: Mapped[str] = mapped_column(Enum("entero", "decimal", "texto", "lista", "booleano"))
    nombre: Mapped[str] = mapped_column(String(80))
    descripcion: Mapped[str] = mapped_column(String(255))
    minimo: Mapped[float | None] = mapped_column(Dec(10, 3))
    maximo: Mapped[float | None] = mapped_column(Dec(10, 3))
    opciones: Mapped[str | None] = mapped_column(String(150))
    actualizado_en: Mapped[datetime | None] = mapped_column(DateTime)
    actualizado_por: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id", ondelete="SET NULL"))


class Bitacora(Base):
    __tablename__ = "bitacora"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    usuario_id: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id", ondelete="SET NULL"))
    accion: Mapped[str] = mapped_column(String(40))
    entidad: Mapped[str | None] = mapped_column(String(40))
    entidad_id: Mapped[int | None] = mapped_column(Integer)
    detalle: Mapped[str | None] = mapped_column(String(500))
    ip: Mapped[str | None] = mapped_column(String(45))
    fecha: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    usuario: Mapped[Usuario | None] = relationship(lazy="joined")


# ---------------------------------------------------------------------------
#  Bibliotecas
# ---------------------------------------------------------------------------
class TipoSuelo(Base):
    __tablename__ = "tipos_suelo"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    nombre: Mapped[str] = mapped_column(String(40), unique=True)
    descripcion: Mapped[str | None] = mapped_column(String(255))


class Cultivo(Base):
    __tablename__ = "cultivos"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    usuario_id: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id", ondelete="CASCADE"))
    nombre: Mapped[str] = mapped_column(String(60))
    humedad_ideal_pct: Mapped[float] = mapped_column(Dec(5, 2))
    descripcion: Mapped[str | None] = mapped_column(String(255))

    etapas: Mapped[list["CultivoEtapa"]] = relationship(
        back_populates="cultivo", cascade="all, delete-orphan",
        order_by="CultivoEtapa.orden", lazy="selectin")


class CultivoEtapa(Base):
    __tablename__ = "cultivo_etapas"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    cultivo_id: Mapped[int] = mapped_column(ForeignKey("cultivos.id", ondelete="CASCADE"))
    orden: Mapped[int] = mapped_column(Integer)
    nombre: Mapped[str] = mapped_column(String(40))
    kc: Mapped[float] = mapped_column(Dec(4, 2))
    dias: Mapped[int] = mapped_column(Integer)

    cultivo: Mapped[Cultivo] = relationship(back_populates="etapas", lazy="joined")


class Clima(Base):
    __tablename__ = "climas"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    usuario_id: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id", ondelete="CASCADE"))
    nombre: Mapped[str] = mapped_column(String(60))
    temp_max_c: Mapped[float] = mapped_column(Dec(4, 1))
    temp_min_c: Mapped[float] = mapped_column(Dec(4, 1))
    humedad_relativa_pct: Mapped[float] = mapped_column(Dec(5, 2))
    lluvia_mm: Mapped[float] = mapped_column(Dec(6, 2))
    horas_sol: Mapped[float] = mapped_column(Dec(4, 2))
    descripcion: Mapped[str | None] = mapped_column(String(255))


TIPOS_RIEGO = ("goteo", "aspersion", "microaspersion", "pivot", "gravedad")


class SistemaRiego(Base):
    __tablename__ = "sistemas_riego"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    usuario_id: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id", ondelete="CASCADE"))
    nombre: Mapped[str] = mapped_column(String(60))
    tipo: Mapped[str] = mapped_column(Enum(*TIPOS_RIEGO))
    eficiencia_pct: Mapped[float] = mapped_column(Dec(5, 2))
    caudal_emisor_lh: Mapped[float] = mapped_column(Dec(9, 2))
    emisores_m2: Mapped[float] = mapped_column(Dec(10, 5))
    descripcion: Mapped[str | None] = mapped_column(String(255))


class Sensor(Base):
    __tablename__ = "sensores"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    codigo: Mapped[str] = mapped_column(Enum("humedad_suelo", "temperatura", "caudal", "nivel_tanque"), unique=True)
    nombre: Mapped[str] = mapped_column(String(60))
    modelo: Mapped[str] = mapped_column(String(60))
    unidad: Mapped[str] = mapped_column(String(10))
    senal: Mapped[str] = mapped_column(Enum("analogica", "digital"))


class MicroSensor(Base):
    __tablename__ = "microcontrolador_sensores"
    microcontrolador_id: Mapped[int] = mapped_column(ForeignKey("microcontroladores.id", ondelete="CASCADE"), primary_key=True)
    sensor_id: Mapped[int] = mapped_column(ForeignKey("sensores.id"), primary_key=True)
    pin: Mapped[str] = mapped_column(String(30))

    sensor: Mapped[Sensor] = relationship(lazy="joined")


class Microcontrolador(Base):
    __tablename__ = "microcontroladores"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    nombre: Mapped[str] = mapped_column(String(60))
    chip: Mapped[str] = mapped_column(String(40))
    voltaje_v: Mapped[float] = mapped_column(Dec(3, 1))
    pines_analogicos: Mapped[int] = mapped_column(Integer)
    pines_digitales: Mapped[int] = mapped_column(Integer)
    frecuencia_lectura_s: Mapped[int] = mapped_column(Integer)
    descripcion: Mapped[str | None] = mapped_column(String(255))

    conexiones: Mapped[list[MicroSensor]] = relationship(cascade="all, delete-orphan", lazy="selectin")

    @property
    def codigos_sensores(self) -> set[str]:
        return {c.sensor.codigo for c in self.conexiones}


# ---------------------------------------------------------------------------
#  Parcelas y sectores
# ---------------------------------------------------------------------------
class Parcela(Base):
    __tablename__ = "parcelas"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuarios.id", ondelete="CASCADE"))
    nombre: Mapped[str] = mapped_column(String(80))
    area_m2: Mapped[float] = mapped_column(Dec(12, 2))
    tipo_suelo_id: Mapped[int] = mapped_column(ForeignKey("tipos_suelo.id"))
    ubicacion: Mapped[str | None] = mapped_column(String(120))
    # El tanque de la parcela: lo comparten todos sus sectores. Cada riego le
    # descuenta el agua que gasta y solo se llena cuando el usuario lo llena.
    tanque_capacidad_l: Mapped[float] = mapped_column(Dec(12, 2), default=1000)
    tanque_nivel_l: Mapped[float] = mapped_column(Dec(12, 2), default=1000)
    creado_en: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    tipo_suelo: Mapped[TipoSuelo] = relationship(lazy="joined")
    usuario: Mapped[Usuario] = relationship(lazy="joined")
    sectores: Mapped[list["Sector"]] = relationship(
        back_populates="parcela", cascade="all, delete-orphan",
        order_by="Sector.orden", lazy="selectin")


class Sector(Base):
    __tablename__ = "sectores"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    parcela_id: Mapped[int] = mapped_column(ForeignKey("parcelas.id", ondelete="CASCADE"))
    nombre: Mapped[str] = mapped_column(String(40))
    orden: Mapped[int] = mapped_column(Integer, default=1)
    area_m2: Mapped[float] = mapped_column(Dec(12, 2))
    cultivo_etapa_id: Mapped[int] = mapped_column(ForeignKey("cultivo_etapas.id"))
    sistema_riego_id: Mapped[int] = mapped_column(ForeignKey("sistemas_riego.id"))
    valvula: Mapped[str] = mapped_column(String(40))
    # Humedad del suelo medida en el último riego (None = nunca se ha regado)
    # y cuánto baja por día después (lo que consume el cultivo). Ver servicios/campo.py.
    humedad_pct: Mapped[float | None] = mapped_column(Dec(5, 2))
    humedad_en: Mapped[datetime | None] = mapped_column(DateTime)
    perdida_pct_dia: Mapped[float | None] = mapped_column(Dec(5, 2))

    parcela: Mapped[Parcela] = relationship(back_populates="sectores", lazy="joined")
    etapa: Mapped[CultivoEtapa] = relationship(lazy="joined")
    sistema: Mapped[SistemaRiego] = relationship(lazy="joined")


# ---------------------------------------------------------------------------
#  Simulaciones
# ---------------------------------------------------------------------------
ESTADOS_SIM = ("PENDIENTE", "CALCULADA", "EN_CURSO", "PAUSADA", "TERMINADA", "AGUA_AGOTADA", "DETENIDA")
ESTADOS_FINALES = {"TERMINADA", "AGUA_AGOTADA", "DETENIDA"}


class Simulacion(Base):
    __tablename__ = "simulaciones"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuarios.id", ondelete="CASCADE"))
    sector_id: Mapped[int] = mapped_column(ForeignKey("sectores.id", ondelete="CASCADE"))
    clima_id: Mapped[int] = mapped_column(ForeignKey("climas.id"))
    sistema_riego_id: Mapped[int] = mapped_column(ForeignKey("sistemas_riego.id"))
    microcontrolador_id: Mapped[int] = mapped_column(ForeignKey("microcontroladores.id"))
    reserva_tanque_l: Mapped[float] = mapped_column(Dec(12, 2))
    hora_inicio: Mapped[datetime] = mapped_column(DateTime)
    estado: Mapped[str] = mapped_column(Enum(*ESTADOS_SIM), default="PENDIENTE")
    minuto_actual: Mapped[int] = mapped_column(Integer, default=0)
    # Foto del cálculo
    eto_mm: Mapped[float | None] = mapped_column(Dec(7, 3))
    kc: Mapped[float | None] = mapped_column(Dec(4, 2))
    etc_mm: Mapped[float | None] = mapped_column(Dec(7, 3))
    lluvia_efectiva_mm: Mapped[float | None] = mapped_column(Dec(7, 3))
    riego_neto_mm: Mapped[float | None] = mapped_column(Dec(7, 3))
    riego_bruto_mm: Mapped[float | None] = mapped_column(Dec(7, 3))
    litros_necesarios: Mapped[float | None] = mapped_column(Dec(14, 2))
    caudal_total_lh: Mapped[float | None] = mapped_column(Dec(14, 2))
    duracion_min: Mapped[float | None] = mapped_column(Dec(10, 2))
    minuto_fin: Mapped[int | None] = mapped_column(Integer)
    humedad_inicial_pct: Mapped[float | None] = mapped_column(Dec(5, 2))   # humedad real del suelo al empezar
    deficit_pct: Mapped[float | None] = mapped_column(Dec(6, 2))           # parte del riego del día que faltaba
    tanque_capacidad_l: Mapped[float | None] = mapped_column(Dec(12, 2))   # capacidad del tanque al calcular
    umbral_tanque_pct: Mapped[float | None] = mapped_column(Dec(5, 2))
    lluvia_efectiva_pct: Mapped[float | None] = mapped_column(Dec(5, 2))
    metodo_eto: Mapped[str | None] = mapped_column(String(20))
    creado_en: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    calculada_en: Mapped[datetime | None] = mapped_column(DateTime)
    finalizada_en: Mapped[datetime | None] = mapped_column(DateTime)

    usuario: Mapped[Usuario] = relationship(lazy="joined")
    sector: Mapped[Sector] = relationship(lazy="joined")
    clima: Mapped[Clima] = relationship(lazy="joined")
    sistema: Mapped[SistemaRiego] = relationship(lazy="joined")
    micro: Mapped[Microcontrolador] = relationship(lazy="joined")
    alertas: Mapped[list["Alerta"]] = relationship(
        back_populates="simulacion", cascade="all, delete-orphan",
        order_by="Alerta.minuto", lazy="selectin")


class Lectura(Base):
    __tablename__ = "lecturas"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    simulacion_id: Mapped[int] = mapped_column(ForeignKey("simulaciones.id", ondelete="CASCADE"))
    minuto: Mapped[int] = mapped_column(Integer)
    litros_usados: Mapped[float] = mapped_column(Dec(14, 2))
    nivel_tanque_l: Mapped[float | None] = mapped_column(Dec(14, 2))
    humedad_suelo_pct: Mapped[float | None] = mapped_column(Dec(5, 2))
    temperatura_c: Mapped[float | None] = mapped_column(Dec(4, 1))
    caudal_lmin: Mapped[float | None] = mapped_column(Dec(10, 2))


TIPOS_ALERTA = ("RIEGO_TERMINADO", "AGUA_AGOTADA", "TANQUE_BAJO")


class Alerta(Base):
    __tablename__ = "alertas"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    simulacion_id: Mapped[int] = mapped_column(ForeignKey("simulaciones.id", ondelete="CASCADE"))
    tipo: Mapped[str] = mapped_column(Enum(*TIPOS_ALERTA))
    minuto: Mapped[int] = mapped_column(Integer)
    mensaje: Mapped[str] = mapped_column(String(255))
    creada_en: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    leida_en: Mapped[datetime | None] = mapped_column(DateTime)

    simulacion: Mapped[Simulacion] = relationship(back_populates="alertas", lazy="joined")


class Informe(Base):
    __tablename__ = "informes"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    simulacion_id: Mapped[int] = mapped_column(ForeignKey("simulaciones.id", ondelete="CASCADE"))
    formato: Mapped[str] = mapped_column(Enum("PDF", "WORD"))
    secciones: Mapped[str] = mapped_column(String(100))
    generado_por: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id", ondelete="SET NULL"))
    generado_en: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
