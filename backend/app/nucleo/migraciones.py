"""
AgroAlert - Pone al día una base de datos creada con una versión anterior
---------------------------------------------------------------------------
Si la base se importó antes de que existieran el tanque de la parcela y la
humedad del sector, al arrancar el backend se le agregan las columnas que le
faltan (sin borrar nada). Una base nueva, importada del agroalert.sql de
ahora, ya las trae y aquí no se hace nada.

Lo mismo, a mano, está en basedatos/actualizacion_estado_real.sql.

Y si la base está vacía (recién creada, como la MySQL de Railway), se cargan
en ella las tablas y los datos iniciales de basedatos/agroalert.sql: así no
hay que importar nada a mano. Una base que ya tiene tablas nunca se borra.
"""
import logging
import re
from pathlib import Path

from pymysql.constants import CLIENT
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.pool import NullPool

log = logging.getLogger("agroalert.migraciones")

ESQUEMA = Path(__file__).resolve().parents[3] / "basedatos" / "agroalert.sql"
# El script crea su propia base "agroalert"; aquí se usa la que trae la URL de
# conexión (en Railway se llama "railway"), así que esas tres órdenes se quitan.
ORDENES_DE_BASE = re.compile(r"^\s*(DROP\s+DATABASE|CREATE\s+DATABASE|USE)\b[^;]*;", re.M | re.I)


def crear_si_vacia(motor: Engine) -> None:
    try:
        if inspect(motor).has_table("usuarios"):
            return
        if not ESQUEMA.is_file():
            log.warning("La base está vacía y no se encontró %s para crearla.", ESQUEMA)
            return
        sql = ORDENES_DE_BASE.sub("", ESQUEMA.read_text(encoding="utf-8"))
        # El script trae muchas órdenes seguidas: se mandan de una vez (multi-statements)
        temporal = create_engine(motor.url, poolclass=NullPool,
                                 connect_args={"client_flag": CLIENT.MULTI_STATEMENTS | CLIENT.FOUND_ROWS})
        con = temporal.raw_connection()
        try:
            with con.cursor() as cur:
                cur.execute(sql)
                while cur.nextset():
                    pass
            con.commit()
        finally:
            con.close()
            temporal.dispose()
        log.info("Base vacía: se crearon las tablas y los datos iniciales (%s).", ESQUEMA.name)
    except Exception as e:   # sin base no se puede crear; el error real saldrá en la primera petición
        log.error("No se pudo crear la base desde %s: %s", ESQUEMA.name, e)

COLUMNAS: dict[str, list[tuple[str, str]]] = {
    "parcelas": [
        ("tanque_capacidad_l", "DECIMAL(12,2) NOT NULL DEFAULT 1000.00 AFTER ubicacion"),
        ("tanque_nivel_l", "DECIMAL(12,2) NOT NULL DEFAULT 1000.00 AFTER tanque_capacidad_l"),
    ],
    "sectores": [
        ("humedad_pct", "DECIMAL(5,2) NULL AFTER valvula"),
        ("humedad_en", "DATETIME NULL AFTER humedad_pct"),
        ("perdida_pct_dia", "DECIMAL(5,2) NULL AFTER humedad_en"),
    ],
    "simulaciones": [
        ("deficit_pct", "DECIMAL(6,2) NULL AFTER humedad_inicial_pct"),
        ("tanque_capacidad_l", "DECIMAL(12,2) NULL AFTER deficit_pct"),
    ],
}


def actualizar_tablas(motor: Engine) -> None:
    try:
        revisor = inspect(motor)
        agregadas = 0
        with motor.begin() as con:
            for tabla, columnas in COLUMNAS.items():
                existentes = {c["name"] for c in revisor.get_columns(tabla)}
                for nombre, definicion in columnas:
                    if nombre not in existentes:
                        con.execute(text(f"ALTER TABLE {tabla} ADD COLUMN {nombre} {definicion}"))
                        log.info("Columna agregada: %s.%s", tabla, nombre)
                        agregadas += 1
            if agregadas:
                con.execute(text("UPDATE parametros SET nombre = :n, descripcion = :d WHERE clave = 'humedad_inicial_pct'"),
                            {"n": "Humedad base del suelo (%)",
                             "d": "Humedad de un sector que nunca se ha regado; tras un día sin riego el suelo vuelve a ella"})
    except Exception as e:   # sin base no se puede revisar; el error real saldrá en la primera petición
        log.warning("No se pudo revisar la estructura de la base: %s", e)
