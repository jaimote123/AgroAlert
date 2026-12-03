"""
AgroAlert - Datos de demostración para la sustentación (F22)
---------------------------------------------------------------------------
Crea un usuario de prueba con una parcela de tres sectores (zona A goteo,
zona B aspersión y zona C pívot) y deja hechas varias simulaciones: una
terminada, una que se queda sin agua y una lista para reproducir en vivo.

Correr (con la base ya creada y el .env listo):
    python cargar_demo.py
Usuario: demo@agroalert.local   Clave: demo12345
Se puede correr varias veces: si el usuario ya existe, no hace nada.
"""
from fastapi.testclient import TestClient

from app.main import app

c = TestClient(app)
CORREO, CLAVE = "demo@agroalert.local", "demo12345"


def ok(r, codigo=200):
    assert r.status_code == codigo, r.text
    return r.json() if r.content else None


r = c.post("/api/auth/registro", json={"nombre": "Estudiante Demo", "correo": CORREO, "clave": CLAVE})
if r.status_code == 409:
    print("El usuario demo ya existe; no se cargó nada nuevo.")
    raise SystemExit
h = {"Authorization": f"Bearer {ok(r, 201)['token']}"}

cultivos = {x["nombre"]: x for x in ok(c.get("/api/cultivos", headers=h))}
sistemas = {x["tipo"]: x for x in ok(c.get("/api/sistemas-riego", headers=h))}
climas = {x["nombre"]: x for x in ok(c.get("/api/climas", headers=h))}

p = ok(c.post("/api/parcelas", headers=h, json={"nombre": "Finca La Esperanza", "area_m2": 900, "tipo_suelo_id": 3,
                                                "ubicacion": "Vereda El Carmen, Cali"}), 201)
sectores = []
for letra, cultivo, etapa, tipo, area in [("A", "Tomate", 2, "goteo", 250), ("B", "Lechuga", 1, "aspersion", 300),
                                          ("C", "Maíz", 2, "pivot", 350)]:
    sectores.append(ok(c.post(f"/api/parcelas/{p['id']}/sectores", headers=h, json={
        "nombre": f"Zona {letra}", "valvula": f"Válvula {letra}", "area_m2": area,
        "cultivo_etapa_id": cultivos[cultivo]["etapas"][etapa]["id"], "sistema_riego_id": sistemas[tipo]["id"],
        "orden": ord(letra) - 64}), 201))


def simular(sector, clima, reserva, hora, hasta_el_final=True):
    s = ok(c.post("/api/simulaciones", headers=h, json={
        "sector_id": sector["id"], "clima_id": climas[clima]["id"], "sistema_riego_id": sector["sistema"]["id"],
        "microcontrolador_id": 2, "reserva_tanque_l": reserva, "hora_inicio": hora}), 201)
    s = ok(c.post(f"/api/simulaciones/{s['id']}/calcular", headers=h))
    if hasta_el_final:
        ok(c.post(f"/api/simulaciones/{s['id']}/iniciar", headers=h))
        ok(c.post(f"/api/simulaciones/{s['id']}/avance", headers=h, json={"minuto": s["minuto_fin"]}))
    return s


simular(sectores[0], "Valle del Cauca", 2000, "2026-12-01T06:00:00")
simular(sectores[1], "Cálido seco", 600, "2026-12-02T07:30:00")
listo = simular(sectores[2], "Templado", 3000, "2026-12-03T06:00:00", hasta_el_final=False)
print(f"Listo. Ingrese con {CORREO} / {CLAVE}. La simulación n.º {listo['id']} quedó lista para reproducir.")
