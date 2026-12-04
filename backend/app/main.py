"""
AgroAlert - Punto de entrada del backend
---------------------------------------------------------------------------
Arranca con:   uvicorn app.main:app --reload
Documentación de todas las rutas (sirve para el manual técnico): /docs

MVC en este proyecto:
  Modelo       app/modelos/tablas.py      las tablas de MySQL
  Controlador  app/controladores/*.py     reciben la petición, revisan permisos
               app/servicios/*.py         y aplican las reglas y el cálculo
  Vista        frontend/ (React)          nunca habla directo con la base:
                                          todo pasa por esta API en JSON

Todas las respuestas de error tienen la forma:
  {"detail": "mensaje para el usuario", "campos": {"campo": "qué está mal"}}
("campos" solo cuando el error es de un campo del formulario).
"""
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from .controladores import admin, alertas_informes, auth, bibliotecas, parcelas, simulaciones
from .nucleo.basedatos import motor
from .nucleo.config import config
from .nucleo.migraciones import actualizar_tablas

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


@asynccontextmanager
async def al_arrancar(_app: FastAPI):
    actualizar_tablas(motor)   # agrega las columnas nuevas si la base es de una versión anterior
    yield


app = FastAPI(title="AgroAlert API", version="0.1.0", lifespan=al_arrancar,
              description="Simulador de riego con alertas · Introducción a la Ingeniería · UNIAJC")

app.add_middleware(CORSMiddleware, allow_origins=[config().FRONTEND_URL, "http://127.0.0.1:5173"],
                   allow_methods=["*"], allow_headers=["*"],
                   expose_headers=["Content-Disposition"])

for modulo in (auth, admin, bibliotecas, parcelas, simulaciones, alertas_informes):
    app.include_router(modulo.router)


# ---- Errores en español ----------------------------------------------------
MENSAJES = {
    "missing": "Este campo es obligatorio.",
    "string_too_short": "Debe tener al menos {min_length} caracteres.",
    "string_too_long": "Debe tener máximo {max_length} caracteres.",
    "greater_than": "Debe ser mayor que {gt}.",
    "greater_than_equal": "Debe ser mayor o igual a {ge}.",
    "less_than": "Debe ser menor que {lt}.",
    "less_than_equal": "Debe ser menor o igual a {le}.",
    "float_parsing": "Debe ser un número.",
    "int_parsing": "Debe ser un número entero.",
    "datetime_parsing": "Escriba una fecha y hora válidas.",
    "datetime_from_date_parsing": "Escriba una fecha y hora válidas.",
    "too_short": "Agregue al menos {min_length}.",
    "too_long": "Máximo {max_length} elementos.",
    "string_pattern_mismatch": "El valor no es válido.",
    "bool_parsing": "Debe ser sí o no.",
}


def _mensaje(err: dict) -> tuple[str, str]:
    campo = ".".join(str(x) for x in err["loc"] if x not in ("body", "query", "path"))
    tipo = err["type"]
    texto = err.get("msg", "Valor no válido.")
    if tipo == "value_error":
        # Los validadores propios mandan "campo|mensaje" o solo "mensaje"
        texto = str(err.get("ctx", {}).get("error", texto)).removeprefix("Value error, ")
        if "|" in texto:
            campo, texto = texto.split("|", 1)
        elif "email" in texto.lower():
            texto = "Escriba un correo válido."
    elif tipo in MENSAJES:
        try:
            texto = MENSAJES[tipo].format(**err.get("ctx", {}))
        except (KeyError, IndexError):
            texto = MENSAJES[tipo]
    return campo or "general", texto


@app.exception_handler(RequestValidationError)
async def errores_de_validacion(request: Request, exc: RequestValidationError):
    campos: dict[str, str] = {}
    for err in exc.errors():
        campo, texto = _mensaje(err)
        campos.setdefault(campo, texto)
    return JSONResponse(status_code=422, content={"detail": "Revise los campos marcados.", "campos": campos})


@app.exception_handler(StarletteHTTPException)
async def errores_http(request: Request, exc: StarletteHTTPException):
    if isinstance(exc.detail, dict):
        contenido = {"detail": exc.detail.get("mensaje", "Error"), "campos": exc.detail.get("campos", {})}
    else:
        contenido = {"detail": exc.detail}
    return JSONResponse(status_code=exc.status_code, content=contenido, headers=getattr(exc, "headers", None))


@app.get("/api/salud", tags=["Sistema"])
def salud():
    return {"estado": "ok", "sistema": "AgroAlert"}
