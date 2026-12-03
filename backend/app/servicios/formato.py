"""
AgroAlert - Formato de números en español (1.234,5)
"""


def numero(valor: float | None, decimales: int = 0) -> str:
    if valor is None:
        return "—"
    texto = f"{valor:,.{decimales}f}"            # 1,234.50
    return texto.replace(",", "_").replace(".", ",").replace("_", ".")  # 1.234,50
