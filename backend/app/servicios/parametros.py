"""
AgroAlert - Parámetros del sistema (F24)
---------------------------------------------------------------------------
Las reglas que el administrador puede cambiar sin tocar código viven en la
tabla parametros. Este servicio las lee ya convertidas a su tipo y valida un
valor nuevo antes de guardarlo.

Uso:  umbral = leer(db, "umbral_tanque_bajo_pct")   -> 20.0
"""
from sqlalchemy.orm import Session

from ..modelos.tablas import Parametro

# Valor de respaldo si alguien borra una fila de la tabla: el sistema sigue
# funcionando con el valor de fábrica en vez de caerse.
POR_DEFECTO: dict[str, object] = {
    "umbral_tanque_bajo_pct": 20.0,
    "lluvia_efectiva_pct": 80.0,
    "velocidades_simulacion": "1,10,60",
    "metodo_eto": "penman",
    "latitud_grados": 3.45,
    "altitud_m": 1000.0,
    "viento_m_s": 2.0,
    "humedad_inicial_pct": 35.0,
    "registro_abierto": True,
    "sesion_horas": 8,
    "token_minutos": 30,
}


def convertir(tipo: str, valor: str):
    if tipo == "entero":
        return int(float(valor))
    if tipo == "decimal":
        return float(valor)
    if tipo == "booleano":
        return valor.strip().lower() in ("1", "true", "si", "sí")
    return valor


def leer(db: Session, clave: str):
    fila = db.get(Parametro, clave)
    if fila is None:
        return POR_DEFECTO[clave]
    try:
        return convertir(fila.tipo, fila.valor)
    except ValueError:
        return POR_DEFECTO[clave]


def todos(db: Session) -> dict[str, object]:
    valores = dict(POR_DEFECTO)
    for fila in db.query(Parametro).all():
        try:
            valores[fila.clave] = convertir(fila.tipo, fila.valor)
        except ValueError:
            pass
    return valores


def velocidades(db: Session) -> list[int]:
    texto = str(leer(db, "velocidades_simulacion"))
    lista = sorted({int(v) for v in texto.replace(" ", "").split(",") if v.isdigit() and int(v) > 0})
    return lista or [1, 10, 60]


def validar(param: Parametro, valor: str) -> str:
    """Devuelve el valor limpio o lanza ValueError con el motivo en español."""
    valor = str(valor).strip()
    if param.tipo in ("entero", "decimal"):
        try:
            numero = float(valor.replace(",", "."))
        except ValueError:
            raise ValueError("Debe ser un número.")
        if param.tipo == "entero" and not numero.is_integer():
            raise ValueError("Debe ser un número entero.")
        if param.minimo is not None and numero < param.minimo:
            raise ValueError(f"No puede ser menor que {param.minimo:g}.")
        if param.maximo is not None and numero > param.maximo:
            raise ValueError(f"No puede ser mayor que {param.maximo:g}.")
        return str(int(numero)) if param.tipo == "entero" else f"{numero:g}"
    if param.tipo == "booleano":
        return "1" if valor.lower() in ("1", "true", "si", "sí") else "0"
    if param.tipo == "lista":
        opciones = [o.strip() for o in (param.opciones or "").split(",")]
        if valor not in opciones:
            raise ValueError(f"Debe ser una de: {', '.join(opciones)}.")
        return valor
    if param.clave == "velocidades_simulacion":
        partes = [p.strip() for p in valor.split(",") if p.strip()]
        if not partes or not all(p.isdigit() and 0 < int(p) <= 600 for p in partes):
            raise ValueError("Escriba números enteros entre 1 y 600 separados por coma, por ejemplo 1,10,60.")
        return ",".join(partes)
    if not valor:
        raise ValueError("No puede quedar vacío.")
    return valor[:100]
