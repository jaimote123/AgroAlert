"""
AgroAlert - Bitácora (F25)
---------------------------------------------------------------------------
Anota quién hizo qué. Se escribe en una sesión aparte de la petición para que:
  1) un ingreso fallido quede anotado aunque la petición termine en error, y
  2) si anotar falla, lo demás siga igual (la bitácora nunca tumba el sistema).
"""
import logging

from ..modelos.tablas import Bitacora
from ..nucleo.basedatos import SesionLocal

log = logging.getLogger("agroalert.bitacora")


def anotar(accion: str, usuario_id: int | None = None, entidad: str | None = None,
           entidad_id: int | None = None, detalle: str | None = None, ip: str | None = None) -> None:
    db = SesionLocal()
    try:
        db.add(Bitacora(usuario_id=usuario_id, accion=accion[:40], entidad=entidad,
                        entidad_id=entidad_id, detalle=(detalle or None) and detalle[:500], ip=ip))
        db.commit()
    except Exception:  # noqa: BLE001 - a propósito: anotar nunca debe tumbar la petición
        db.rollback()
        log.exception("No se pudo anotar en la bitácora: %s", accion)
    finally:
        db.close()
