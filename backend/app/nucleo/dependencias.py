"""
AgroAlert - Guardia de sesión y permisos (F23)
---------------------------------------------------------------------------
Lo mismo que hace Guardia.php en HANA, pero con las dependencias de FastAPI:

    @router.get("/algo")
    def ver(usuario: Usuario = Depends(requiere("bitacora.ver"))): ...

* Sin token, o con token vencido -> 401 "Tu sesión terminó..."
* Con sesión pero sin la casilla del permiso -> 403
* Usuario desactivado -> 401 (se le cierra la sesión aunque el token siga vivo)
"""
from collections.abc import Callable

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from ..modelos.tablas import Usuario
from .basedatos import obtener_db
from .seguridad import leer_token

_bearer = HTTPBearer(auto_error=False)


def usuario_actual(
    cred: HTTPAuthorizationCredentials | None = Depends(_bearer),
    db: Session = Depends(obtener_db),
) -> Usuario:
    usuario_id = leer_token(cred.credentials) if cred else None
    usuario = db.get(Usuario, usuario_id) if usuario_id else None
    if not usuario or not usuario.activo:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Tu sesión terminó. Vuelve a iniciar sesión.")
    return usuario


def requiere(*permisos: str) -> Callable[..., Usuario]:
    """Deja pasar si el rol del usuario tiene AL MENOS UNO de los permisos."""
    def _revisar(usuario: Usuario = Depends(usuario_actual)) -> Usuario:
        if not any(usuario.puede(p) for p in permisos):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Tu rol no tiene permiso para esta acción.")
        return usuario
    return _revisar


def ip_cliente(request: Request) -> str | None:
    """IP de quien hace la petición (para la bitácora). Respeta un proxy si lo hay."""
    reenviada = request.headers.get("x-forwarded-for")
    if reenviada:
        return reenviada.split(",")[0].strip()[:45]
    return request.client.host[:45] if request.client else None


def puede_ver(usuario: Usuario, dueno_id: int | None) -> bool:
    """Lo propio, lo del sistema (dueño NULL) o todo si tiene datos.ver_todos."""
    return dueno_id is None or dueno_id == usuario.id or usuario.puede("datos.ver_todos")


def exigir_dueno(usuario: Usuario, dueno_id: int | None, que: str = "este registro") -> None:
    """Solo el dueño edita lo suyo (como en HANA: solo quien la llenó la corrige)."""
    if dueno_id != usuario.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, f"Solo quien creó {que} puede cambiarlo.")


def no_encontrado(que: str) -> HTTPException:
    return HTTPException(status.HTTP_404_NOT_FOUND, f"No se encontró {que}.")
