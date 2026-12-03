"""
Pruebas del motor de cálculo (F20): se comparan contra valores hechos a mano
y contra el ejemplo resuelto de la FAO.
Correr:  pytest -q
"""
import math
from datetime import datetime

import pytest

from app.servicios.calculo import calcular_riego, eto_hargreaves, eto_penman, radiacion_extraterrestre
from app.servicios.simulador import armar_pelicula


def test_radiacion_ejemplo_fao_8():
    # FAO-56 ejemplo 8: 20° S, 3 de septiembre (día 246) -> Ra = 32,2 MJ/m²/día
    ra, _ = radiacion_extraterrestre(-20, 246)
    assert ra == pytest.approx(32.2, abs=0.1)


def test_penman_ejemplo_fao_18():
    # FAO-56 ejemplo 18 (Uccle, 6 de julio): ETo = 3,9 mm/día. Aquí se usa la
    # humedad relativa media (73,5 %) en vez de la máxima y la mínima, por eso
    # se acepta un margen de 0,3 mm.
    eto = eto_penman(21.5, 12.3, 73.5, 9.25, 50.8, 100, 2.078, 187)
    assert eto == pytest.approx(3.9, abs=0.3)


def test_hargreaves_razonable():
    assert 3 < eto_hargreaves(30, 19, 3.45, 150) < 6


def test_riego_hecho_a_mano():
    # ETo 4 × Kc 1,15 = 4,6; lluvia 2 × 80 % = 1,6; neto 3,0; bruto 3,0 / 0,9 = 3,333
    # litros = 3,333 × 100 m² = 333,3 L; caudal = 2 L/h × 4/m² × 100 = 800 L/h; 25 min
    r = calcular_riego(eto=4, kc=1.15, lluvia_mm=2, lluvia_efectiva_pct=80, eficiencia_pct=90,
                       caudal_emisor_lh=2, emisores_m2=4, area_m2=100, reserva_l=500)
    assert r.etc_mm == pytest.approx(4.6)
    assert r.riego_neto_mm == pytest.approx(3.0)
    assert r.litros_necesarios == pytest.approx(333.33, abs=0.01)
    assert r.duracion_min == pytest.approx(25.0, abs=0.01)
    assert r.alcanza_reserva and r.minutos_hasta_vaciar is None


def test_lluvia_cubre_todo():
    r = calcular_riego(eto=3, kc=1, lluvia_mm=10, lluvia_efectiva_pct=80, eficiencia_pct=90,
                       caudal_emisor_lh=2, emisores_m2=4, area_m2=100, reserva_l=10)
    assert r.litros_necesarios == 0 and r.duracion_min == 0


def test_area_cero_falla():
    with pytest.raises(ValueError):
        calcular_riego(eto=3, kc=1, lluvia_mm=0, lluvia_efectiva_pct=80, eficiencia_pct=90,
                       caudal_emisor_lh=2, emisores_m2=4, area_m2=0, reserva_l=10)


def _peli(reserva):
    r = calcular_riego(eto=4, kc=1.15, lluvia_mm=2, lluvia_efectiva_pct=80, eficiencia_pct=90,
                       caudal_emisor_lh=2, emisores_m2=4, area_m2=100, reserva_l=reserva)
    return armar_pelicula(simulacion_id=7, resultado=r, hora_inicio=datetime(2026, 12, 3, 6, 0),
                          humedad_inicial=35, humedad_ideal=70, tmin=15, tmax=26, umbral_pct=20,
                          sensores={"humedad_suelo", "temperatura", "caudal", "nivel_tanque"}, sector="Zona A")


def test_pelicula_riego_terminado():
    p = _peli(1000)
    assert p.estado_final == "TERMINADA" and p.minuto_fin == 25
    assert [a.tipo for a in p.alertas] == ["RIEGO_TERMINADO"]
    assert p.pasos[-1].litros_usados == pytest.approx(333.33, abs=0.01)
    assert p.pasos[-1].humedad_suelo_pct == pytest.approx(70, abs=1)


def test_pelicula_agua_agotada_y_tanque_bajo():
    p = _peli(200)          # 200 L a 800 L/h se acaban en 15 min
    assert p.estado_final == "AGUA_AGOTADA" and p.minuto_fin == 15
    tipos = {a.tipo: a.minuto for a in p.alertas}
    assert tipos["AGUA_AGOTADA"] == 15
    assert tipos["TANQUE_BAJO"] == math.ceil(160 / (800 / 60))   # 160 L usados = 20 % restante
    assert p.pasos[-1].nivel_tanque_l == 0


def test_pelicula_repetible():
    assert _peli(1000).pasos == _peli(1000).pasos
