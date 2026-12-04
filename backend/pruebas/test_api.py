"""
Prueba de punta a punta de la API: registro, parcela con sectores, simulación,
alertas, informes, permisos y administración.
"""
import pytest


def entrar(cliente, correo, clave):
    r = cliente.post("/api/auth/ingreso", json={"correo": correo, "clave": clave})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture(scope="module")
def admin(cliente):
    return entrar(cliente, "admin@agroalert.local", "AgroAlert2026")


@pytest.fixture(scope="module")
def ana(cliente):
    r = cliente.post("/api/auth/registro", json={"nombre": "Ana Pérez", "correo": "ana@correo.com", "clave": "clave12345"})
    assert r.status_code == 201, r.text
    assert r.json()["usuario"]["rol"]["nombre"] == "Estudiante/Agricultor"
    return {"Authorization": f"Bearer {r.json()['token']}"}


def test_api_sesion(cliente, admin):
    assert cliente.get("/api/auth/yo").status_code == 401
    r = cliente.post("/api/auth/ingreso", json={"correo": "admin@agroalert.local", "clave": "mala"})
    assert r.status_code == 401 and "no coinciden" in r.json()["detail"]
    yo = cliente.get("/api/auth/yo", headers=admin).json()
    assert "roles.gestionar" in yo["usuario"]["permisos"] and yo["velocidades"] == [1, 10, 60]


def test_api_registro_duplicado_y_validacion(cliente, ana):
    r = cliente.post("/api/auth/registro", json={"nombre": "Ana", "correo": "ANA@correo.com", "clave": "clave12345"})
    assert r.status_code == 409
    r = cliente.post("/api/auth/registro", json={"nombre": "A", "correo": "x", "clave": "1"})
    assert r.status_code == 422 and set(r.json()["campos"]) == {"nombre", "correo", "clave"}


def test_api_permisos(cliente, ana):
    assert cliente.get("/api/bitacora", headers=ana).status_code == 403
    assert cliente.get("/api/parametros", headers=ana).status_code == 403
    r = cliente.put("/api/climas/1", headers=ana, json={"nombre": "Otro", "temp_max_c": 30, "temp_min_c": 20,
                                                        "humedad_relativa_pct": 50, "lluvia_mm": 0, "horas_sol": 8})
    assert r.status_code == 403


def test_api_clima_propio_y_validacion(cliente, ana):
    r = cliente.post("/api/climas", headers=ana, json={"nombre": "Mi finca", "temp_max_c": 20, "temp_min_c": 25,
                                                       "humedad_relativa_pct": 50, "lluvia_mm": 0, "horas_sol": 8})
    assert r.status_code == 422 and "temp_min_c" in r.json()["campos"]
    r = cliente.post("/api/climas", headers=ana, json={"nombre": "Mi finca", "temp_max_c": 31, "temp_min_c": 20,
                                                       "humedad_relativa_pct": 60, "lluvia_mm": 1, "horas_sol": 7})
    assert r.status_code == 201 and r.json()["eto_mm"] > 0 and r.json()["editable"]


def test_api_flujo_completo(cliente, ana, admin):
    p = cliente.post("/api/parcelas", headers=ana, json={"nombre": "La Esperanza", "area_m2": 300, "tipo_suelo_id": 3,
                                                         "tanque_capacidad_l": 150}).json()
    assert p["tanque_nivel_l"] == 150   # el tanque empieza lleno
    tomate = next(c for c in cliente.get("/api/cultivos", headers=ana).json() if c["nombre"] == "Tomate")
    goteo = next(s for s in cliente.get("/api/sistemas-riego", headers=ana).json() if s["tipo"] == "goteo")
    sector = {"nombre": "Zona A", "area_m2": 100, "cultivo_etapa_id": tomate["etapas"][2]["id"],
              "sistema_riego_id": goteo["id"], "valvula": "Válvula A"}
    za = cliente.post(f"/api/parcelas/{p['id']}/sectores", headers=ana, json=sector)
    assert za.status_code == 201, za.text
    grande = cliente.post(f"/api/parcelas/{p['id']}/sectores", headers=ana, json={**sector, "nombre": "Zona B", "area_m2": 250})
    assert grande.status_code == 422 and "area_m2" in grande.json()["campos"]

    base = {"sector_id": za.json()["id"], "clima_id": 2, "sistema_riego_id": goteo["id"],
            "microcontrolador_id": 2, "hora_inicio": "2026-12-03T06:00:00"}
    prev = cliente.post("/api/calculo/previsualizar", headers=ana, json=base).json()
    assert prev["litros_necesarios"] > 150 and not prev["alcanza_reserva"]

    sim = cliente.post("/api/simulaciones", headers=ana, json=base).json()
    assert sim["estado"] == "PENDIENTE"
    assert cliente.post(f"/api/simulaciones/{sim['id']}/iniciar", headers=ana).status_code == 409
    sim = cliente.post(f"/api/simulaciones/{sim['id']}/calcular", headers=ana).json()
    assert sim["estado"] == "CALCULADA" and sim["calculo"]["litros_necesarios"] == prev["litros_necesarios"]
    fin = sim["minuto_fin"]

    cliente.post(f"/api/simulaciones/{sim['id']}/iniciar", headers=ana)
    r = cliente.post(f"/api/simulaciones/{sim['id']}/avance", headers=ana, json={"minuto": fin - 1}).json()
    assert [a["tipo"] for a in r["alertas_nuevas"]] == ["TANQUE_BAJO"]
    r = cliente.post(f"/api/simulaciones/{sim['id']}/avance", headers=ana, json={"minuto": fin + 50}).json()
    assert r["estado"] == "AGUA_AGOTADA" and [a["tipo"] for a in r["alertas_nuevas"]] == ["AGUA_AGOTADA"]
    assert r["minuto_actual"] == fin

    resumen = cliente.get("/api/alertas/resumen", headers=ana).json()
    assert resumen["no_leidas"] == 2
    assert cliente.get("/api/alertas/resumen", headers=admin).json()["no_leidas"] == 0
    cliente.post(f"/api/alertas/{resumen['ultimas'][0]['id']}/leer", headers=ana)
    assert cliente.get("/api/alertas/resumen", headers=ana).json()["no_leidas"] == 1

    series = cliente.get(f"/api/simulaciones/{sim['id']}/series", headers=ana).json()
    assert series["lecturas"][-1]["nivel_tanque_l"] == 0 and len(series["alertas"]) == 2

    pdf = cliente.post(f"/api/simulaciones/{sim['id']}/informe", headers=ana,
                       json={"formato": "pdf", "secciones": ["graficas", "alertas", "lecturas"]})
    assert pdf.status_code == 200 and pdf.content[:4] == b"%PDF"
    docx = cliente.post(f"/api/simulaciones/{sim['id']}/informe", headers=ana, json={"formato": "word"})
    assert docx.status_code == 200 and docx.content[:2] == b"PK"

    datos = cliente.get("/api/simulaciones?buscar=Esperanza&orden=litros&direccion=asc", headers=ana).json()
    assert datos["total"] == 1
    # El docente (datos.ver_todos) la ve pero no la puede detener ni borrar
    assert cliente.get(f"/api/simulaciones/{sim['id']}", headers=admin).status_code == 200
    assert cliente.delete(f"/api/simulaciones/{sim['id']}", headers=admin).status_code == 403

    comp = cliente.post("/api/calculo/comparar", headers=ana, json={
        "sector_id": base["sector_id"], "clima_id": 2, "sistemas": [1, 2, 3, 4, 5], "reserva_tanque_l": 1000}).json()
    assert comp["recomendado_id"] == goteo["id"] and len(comp["filas"]) == 5

    # El riego dejó el tanque vacío: no se puede repetir hasta llenarlo
    assert cliente.get(f"/api/parcelas/{p['id']}", headers=ana).json()["tanque_nivel_l"] == 0
    r = cliente.post(f"/api/simulaciones/{sim['id']}/repetir", headers=ana)
    assert r.status_code == 409 and "vacío" in r.json()["detail"]
    cliente.post(f"/api/parcelas/{p['id']}/tanque", headers=ana, json={"accion": "llenar"})
    rep = cliente.post(f"/api/simulaciones/{sim['id']}/repetir", headers=ana).json()
    assert rep["estado"] == "CALCULADA" and rep["id"] != sim["id"]
    tablero = cliente.get("/api/tablero", headers=ana).json()
    assert tablero["parcelas"][0]["sectores"][0]["ultima"]["id"] == rep["id"]


def test_api_campo_real(cliente, ana):
    """Lo que pasa en un riego queda guardado: tanque, humedad y el siguiente cálculo."""
    p = cliente.post("/api/parcelas", headers=ana, json={"nombre": "El Recreo", "area_m2": 200, "tipo_suelo_id": 2,
                                                         "tanque_capacidad_l": 5000}).json()
    lechuga = next(c for c in cliente.get("/api/cultivos", headers=ana).json() if c["nombre"] == "Lechuga")
    goteo = next(s for s in cliente.get("/api/sistemas-riego", headers=ana).json() if s["tipo"] == "goteo")
    za, zb = (cliente.post(f"/api/parcelas/{p['id']}/sectores", headers=ana, json={
        "nombre": n, "area_m2": 80, "cultivo_etapa_id": lechuga["etapas"][1]["id"], "sistema_riego_id": goteo["id"],
        "valvula": f"V-{n}"}).json() for n in ("Zona A", "Zona B"))
    assert za["humedad_pct"] is None   # nunca se ha regado

    def datos(sector, hora):
        return {"sector_id": sector["id"], "clima_id": 2, "sistema_riego_id": goteo["id"],
                "microcontrolador_id": 2, "hora_inicio": hora}

    def regar(sector, hora):
        s = cliente.post("/api/simulaciones", headers=ana, json=datos(sector, hora)).json()
        s = cliente.post(f"/api/simulaciones/{s['id']}/calcular", headers=ana).json()
        cliente.post(f"/api/simulaciones/{s['id']}/iniciar", headers=ana)
        return s

    s1 = regar(za, "2026-12-01T06:00:00")
    assert s1["reserva_tanque_l"] == 5000 and s1["calculo"]["deficit_pct"] == 100
    # Mientras riega la zona A no se puede abrir la B ni tocar el tanque
    s2 = cliente.post("/api/simulaciones", headers=ana, json=datos(zb, "2026-12-01T06:00:00")).json()
    cliente.post(f"/api/simulaciones/{s2['id']}/calcular", headers=ana)
    assert cliente.post(f"/api/simulaciones/{s2['id']}/iniciar", headers=ana).status_code == 409
    assert cliente.post(f"/api/parcelas/{p['id']}/tanque", headers=ana, json={"accion": "llenar"}).status_code == 409

    r = cliente.post(f"/api/simulaciones/{s1['id']}/avance", headers=ana, json={"minuto": s1["minuto_fin"]}).json()
    assert r["estado"] == "TERMINADA"
    parcela = cliente.get(f"/api/parcelas/{p['id']}", headers=ana).json()
    assert parcela["tanque_nivel_l"] == pytest.approx(5000 - s1["litros_necesarios"], abs=0.02)

    # Justo después del riego el suelo está en la humedad ideal: no hace falta regar
    fin = f"2026-12-01T{6 + s1['minuto_fin'] // 60:02d}:{s1['minuto_fin'] % 60:02d}:00"
    prev = cliente.post("/api/calculo/previsualizar", headers=ana, json=datos(za, fin)).json()
    assert prev["humedad_actual_pct"] == lechuga["humedad_ideal_pct"] and prev["litros_necesarios"] == 0
    assert prev["reserva_l"] == parcela["tanque_nivel_l"]
    # Un día después el cultivo ya se tomó esa agua: vuelve a pedir el riego completo
    prev = cliente.post("/api/calculo/previsualizar", headers=ana, json=datos(za, fin.replace("12-01", "12-02"))).json()
    assert prev["deficit_pct"] == pytest.approx(100, abs=1)
    assert prev["litros_necesarios"] == pytest.approx(s1["litros_necesarios"], rel=0.02)

    # La zona B se había calculado con el tanque lleno: al iniciar se recalcula con lo que quedó
    r = cliente.post(f"/api/simulaciones/{s2['id']}/iniciar", headers=ana).json()
    assert r["simulacion"]["reserva_tanque_l"] == parcela["tanque_nivel_l"]
    cliente.post(f"/api/simulaciones/{s2['id']}/detener", headers=ana)

    # Tanque: no se puede pasar de la capacidad
    r = cliente.post(f"/api/parcelas/{p['id']}/tanque", headers=ana, json={"accion": "agregar", "litros": 999999})
    assert r.status_code == 422 and "litros" in r.json()["campos"]
    r = cliente.post(f"/api/parcelas/{p['id']}/tanque", headers=ana, json={"accion": "fijar", "litros": 0}).json()
    assert r["tanque_nivel_l"] == 0
    r = cliente.post("/api/simulaciones", headers=ana, json=datos(za, "2026-12-03T06:00:00"))
    assert r.status_code == 409
    r = cliente.post(f"/api/parcelas/{p['id']}/tanque", headers=ana, json={"accion": "llenar"}).json()
    assert r["tanque_nivel_l"] == 5000


def test_api_admin(cliente, admin):
    r = cliente.put("/api/parametros/umbral_tanque_bajo_pct", headers=admin, json={"valor": "150"})
    assert r.status_code == 422
    r = cliente.put("/api/parametros/umbral_tanque_bajo_pct", headers=admin, json={"valor": "25"})
    assert r.status_code == 200 and r.json()["valor"] == "25"
    # Quitarle al admin su propio permiso de roles dejaría el sistema sin administrador
    roles = cliente.get("/api/roles", headers=admin).json()
    r = cliente.put("/api/roles/1", headers=admin, json={"nombre": "Administrador", "permisos": ["bitacora.ver"]})
    assert r.status_code == 409
    nuevo = cliente.post("/api/roles", headers=admin, json={"nombre": "Invitado", "permisos": ["simulaciones.usar"]})
    assert nuevo.status_code == 201 and len(roles) == 3
    assert cliente.delete(f"/api/roles/{nuevo.json()['id']}", headers=admin).status_code == 204
    bit = cliente.get("/api/bitacora?accion=INGRESO_FALLIDO", headers=admin).json()
    assert bit["total"] >= 1


def test_api_recuperar_clave(cliente, caplog):
    r = cliente.post("/api/auth/olvide-clave", json={"correo": "ana@correo.com"})
    assert r.status_code == 200
    enlace = next(l for l in caplog.text.splitlines() if "restablecer?codigo=" in l)
    codigo = enlace.split("codigo=")[1].strip()
    assert cliente.post("/api/auth/restablecer", json={"codigo": codigo, "clave_nueva": "nueva12345"}).status_code == 200
    assert cliente.post("/api/auth/restablecer", json={"codigo": codigo, "clave_nueva": "otra123456"}).status_code == 400
    entrar(cliente, "ana@correo.com", "nueva12345")
