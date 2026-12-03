"""
Prepara una base de datos SOLO para pruebas (agroalert_pruebas) a partir del
mismo basedatos/agroalert.sql, así las pruebas nunca tocan la base de verdad.

Antes de correr las pruebas de la API:
  * MySQL o MariaDB prendido
  * variable BD_PRUEBAS_URL con un usuario que pueda crear la base, por ejemplo
      mysql+pymysql://root:@localhost:3306/agroalert_pruebas?charset=utf8mb4
Si no está la variable, las pruebas de la API se saltan (las del cálculo corren igual).
"""
import os
import pathlib

import pytest

URL = os.environ.get("BD_PRUEBAS_URL")
if URL:
    os.environ["BD_URL"] = URL


def pytest_collection_modifyitems(config, items):
    if URL:
        return
    saltar = pytest.mark.skip(reason="Falta BD_PRUEBAS_URL")
    for item in items:
        if "api" in item.nodeid:
            item.add_marker(saltar)


@pytest.fixture(scope="session")
def cliente():
    import pymysql
    from sqlalchemy.engine import make_url

    url = make_url(URL)
    sql = (pathlib.Path(__file__).parents[2] / "basedatos" / "agroalert.sql").read_text(encoding="utf-8")
    sql = sql.replace("agroalert;", f"{url.database};").replace("DATABASE agroalert ", f"DATABASE {url.database} ")
    con = pymysql.connect(host=url.host, port=url.port or 3306, user=url.username, password=url.password or "",
                          client_flag=pymysql.constants.CLIENT.MULTI_STATEMENTS)
    with con.cursor() as cur:
        cur.execute(sql)
        while cur.nextset():
            pass
    con.commit()
    con.close()

    from fastapi.testclient import TestClient
    from app.main import app
    return TestClient(app)
