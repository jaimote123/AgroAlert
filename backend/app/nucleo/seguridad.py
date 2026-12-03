"""
AgroAlert - Contraseñas y sesiones (F4, F26)
---------------------------------------------------------------------------
* Las contraseñas se guardan con bcrypt (lleva su propia sal y es lento a
  propósito, para que adivinarlas cueste).
* La sesión es un token JWT firmado con JWT_SECRETO. El frontend lo manda en
  cada petición en el encabezado  Authorization: Bearer <token>.
* Los códigos para restablecer la contraseña se guardan como SHA-256: el
  código de verdad solo viaja en el correo.
"""
import hashlib
import secrets
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt

from .config import config


def cifrar_clave(clave: str) -> str:
    return bcrypt.hashpw(clave.encode("utf-8"), bcrypt.gensalt(12)).decode("ascii")


def verificar_clave(clave: str, clave_hash: str) -> bool:
    try:
        return bcrypt.checkpw(clave.encode("utf-8"), clave_hash.encode("ascii"))
    except ValueError:  # hash dañado o vacío
        return False


def crear_token(usuario_id: int, horas: int) -> str:
    ahora = datetime.now(timezone.utc)
    datos = {"sub": str(usuario_id), "iat": ahora, "exp": ahora + timedelta(hours=horas)}
    return jwt.encode(datos, config().JWT_SECRETO, algorithm=config().JWT_ALGORITMO)


def leer_token(token: str) -> int | None:
    """Devuelve el id del usuario o None si el token es falso o ya venció."""
    try:
        datos = jwt.decode(token, config().JWT_SECRETO, algorithms=[config().JWT_ALGORITMO])
        return int(datos["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        return None


def nuevo_codigo() -> tuple[str, str]:
    """Código de un solo uso para restablecer la clave: (código, su hash)."""
    codigo = secrets.token_urlsafe(32)
    return codigo, hash_codigo(codigo)


def hash_codigo(codigo: str) -> str:
    return hashlib.sha256(codigo.encode("utf-8")).hexdigest()
