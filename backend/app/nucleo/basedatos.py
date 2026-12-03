"""
AgroAlert - Conexión a MySQL
---------------------------------------------------------------------------
Crea el "motor" de SQLAlchemy y entrega una sesión por petición. Los
controladores la piden con  db: Session = Depends(obtener_db)  y al terminar la
petición se cierra sola, haya salido bien o mal.
"""
from collections.abc import Iterator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from .config import config

# pool_pre_ping: si MySQL cerró una conexión por inactividad, la reabre sin error
motor = create_engine(config().BD_URL, pool_pre_ping=True, pool_recycle=3600)
SesionLocal = sessionmaker(bind=motor, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    """Clase madre de todos los modelos (las tablas)."""


def obtener_db() -> Iterator[Session]:
    db = SesionLocal()
    try:
        yield db
    finally:
        db.close()
