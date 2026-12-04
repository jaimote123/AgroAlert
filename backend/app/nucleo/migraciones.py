"""
AgroAlert - Pone al día una base de datos creada con una versión anterior
---------------------------------------------------------------------------
Si la base se importó antes de que existieran el tanque de la parcela y la
humedad del sector, al arrancar el backend se le agregan las columnas que le
faltan (sin borrar nada). Una base nueva, importada del agroalert.sql de
ahora, ya las trae y aquí no se hace nada.

Lo mismo, a mano, está en basedatos/actualizacion_estado_real.sql.
"""
import logging

from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine

log = logging.getLogger("agroalert.migraciones")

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
