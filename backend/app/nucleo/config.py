"""
AgroAlert - Configuración
---------------------------------------------------------------------------
Lee los datos que cambian entre computadores (la conexión a MySQL, la clave de
las sesiones, el correo) del archivo .env. Así el código es el mismo en el
computador de cada integrante y en el servidor de la sustentación.

Las reglas del negocio (umbral del tanque, lluvia efectiva...) NO van aquí:
van en la tabla parametros para que el administrador las cambie sin tocar
código (ver servicios/parametros.py).
"""
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Configuracion(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    BD_URL: str = "mysql+pymysql://root:@localhost:3306/agroalert?charset=utf8mb4"
    JWT_SECRETO: str = "solo-para-desarrollo-cambielo-en-el-archivo-env"
    JWT_ALGORITMO: str = "HS256"
    FRONTEND_URL: str = "http://localhost:5173"

    SMTP_HOST: str = ""
    SMTP_PUERTO: int = 587
    SMTP_USUARIO: str = ""
    SMTP_CLAVE: str = ""
    SMTP_REMITENTE: str = "AgroAlert <no-responder@agroalert.local>"


@lru_cache
def config() -> Configuracion:
    """Una sola instancia para toda la aplicación."""
    return Configuracion()
