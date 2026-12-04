"""
AgroAlert - Formato JSON de lo que SALE de la API (F1)
---------------------------------------------------------------------------
Convierte los modelos a diccionarios con solo lo que la vista necesita (nunca
se manda, por ejemplo, el hash de la contraseña).
Las fechas salen en formato ISO ("2026-12-03T14:30:00").
"""
from datetime import datetime

from ..modelos.tablas import (Alerta, Clima, Cultivo, Lectura, Microcontrolador,
                              Parcela, Rol, Sector, Simulacion, SistemaRiego, Usuario)
from ..servicios.campo import humedad_sector


def iso(fecha):
    return fecha.isoformat(timespec="seconds") if fecha else None


def usuario(u: Usuario, con_permisos: bool = False) -> dict:
    d = {"id": u.id, "nombre": u.nombre, "correo": u.correo, "activo": u.activo,
         "rol": {"id": u.rol.id, "nombre": u.rol.nombre},
         "creado_en": iso(u.creado_en), "ultimo_ingreso": iso(u.ultimo_ingreso)}
    if con_permisos:
        d["permisos"] = sorted(u.rol.codigos)
    return d


def rol(r: Rol, usuarios: int = 0) -> dict:
    return {"id": r.id, "nombre": r.nombre, "descripcion": r.descripcion, "por_defecto": r.por_defecto,
            "permisos": sorted(r.codigos), "usuarios": usuarios}


def propio(dueno_id: int | None, yo: Usuario) -> dict:
    """Marca de quién es un registro de biblioteca y si el usuario lo puede editar."""
    es_sistema = dueno_id is None
    return {"del_sistema": es_sistema,
            "editable": (yo.puede("bibliotecas.sistema") if es_sistema else dueno_id == yo.id)}


def cultivo(c: Cultivo, yo: Usuario) -> dict:
    return {"id": c.id, "nombre": c.nombre, "humedad_ideal_pct": c.humedad_ideal_pct,
            "descripcion": c.descripcion, **propio(c.usuario_id, yo),
            "etapas": [{"id": e.id, "orden": e.orden, "nombre": e.nombre, "kc": e.kc, "dias": e.dias}
                       for e in c.etapas]}


def clima(c: Clima, yo: Usuario, eto: float | None = None) -> dict:
    return {"id": c.id, "nombre": c.nombre, "temp_max_c": c.temp_max_c, "temp_min_c": c.temp_min_c,
            "humedad_relativa_pct": c.humedad_relativa_pct, "lluvia_mm": c.lluvia_mm,
            "horas_sol": c.horas_sol, "descripcion": c.descripcion, "eto_mm": eto, **propio(c.usuario_id, yo)}


def sistema(s: SistemaRiego, yo: Usuario | None = None) -> dict:
    d = {"id": s.id, "nombre": s.nombre, "tipo": s.tipo, "eficiencia_pct": s.eficiencia_pct,
         "caudal_emisor_lh": s.caudal_emisor_lh, "emisores_m2": s.emisores_m2,
         "caudal_m2_lh": round(s.caudal_emisor_lh * s.emisores_m2, 3), "descripcion": s.descripcion}
    if yo:
        d.update(propio(s.usuario_id, yo))
    return d


def micro(m: Microcontrolador) -> dict:
    return {"id": m.id, "nombre": m.nombre, "chip": m.chip, "voltaje_v": m.voltaje_v,
            "pines_analogicos": m.pines_analogicos, "pines_digitales": m.pines_digitales,
            "frecuencia_lectura_s": m.frecuencia_lectura_s, "descripcion": m.descripcion,
            "sensores": [{"sensor_id": x.sensor.id, "codigo": x.sensor.codigo, "nombre": x.sensor.nombre,
                          "modelo": x.sensor.modelo, "unidad": x.sensor.unidad, "senal": x.sensor.senal,
                          "pin": x.pin} for x in m.conexiones]}


def sector(s: Sector) -> dict:
    return {"id": s.id, "parcela_id": s.parcela_id, "nombre": s.nombre, "orden": s.orden, "area_m2": s.area_m2,
            "valvula": s.valvula,
            "cultivo": {"id": s.etapa.cultivo.id, "nombre": s.etapa.cultivo.nombre,
                        "humedad_ideal_pct": s.etapa.cultivo.humedad_ideal_pct},
            "etapa": {"id": s.etapa.id, "nombre": s.etapa.nombre, "kc": s.etapa.kc},
            "sistema": {"id": s.sistema.id, "nombre": s.sistema.nombre, "tipo": s.sistema.tipo},
            # humedad de ahora (ya descontado lo que se ha secado); None = nunca se ha regado
            "humedad_pct": humedad_sector(s, datetime.now()), "humedad_en": iso(s.humedad_en),
            "perdida_pct_dia": s.perdida_pct_dia}


def parcela(p: Parcela, yo: Usuario) -> dict:
    return {"id": p.id, "nombre": p.nombre, "area_m2": p.area_m2, "ubicacion": p.ubicacion,
            "tipo_suelo": {"id": p.tipo_suelo.id, "nombre": p.tipo_suelo.nombre},
            "dueno": {"id": p.usuario.id, "nombre": p.usuario.nombre}, "editable": p.usuario_id == yo.id,
            "area_sectores_m2": round(sum(s.area_m2 for s in p.sectores), 2),
            "tanque_capacidad_l": p.tanque_capacidad_l, "tanque_nivel_l": p.tanque_nivel_l,
            "creado_en": iso(p.creado_en), "sectores": [sector(s) for s in p.sectores]}


def alerta(a: Alerta) -> dict:
    s = a.simulacion.sector
    return {"id": a.id, "tipo": a.tipo, "minuto": a.minuto, "mensaje": a.mensaje,
            "creada_en": iso(a.creada_en), "leida": a.leida_en is not None,
            "simulacion_id": a.simulacion_id,
            "parcela": {"id": s.parcela.id, "nombre": s.parcela.nombre},
            "sector": {"id": s.id, "nombre": s.nombre}}


def simulacion(s: Simulacion, yo: Usuario, completa: bool = False) -> dict:
    sec = s.sector
    d = {"id": s.id, "estado": s.estado, "minuto_actual": s.minuto_actual, "minuto_fin": s.minuto_fin,
         "hora_inicio": iso(s.hora_inicio), "creado_en": iso(s.creado_en),
         "finalizada_en": iso(s.finalizada_en), "reserva_tanque_l": s.reserva_tanque_l,
         "tanque_capacidad_l": s.tanque_capacidad_l or s.reserva_tanque_l,
         "editable": s.usuario_id == yo.id,
         "usuario": {"id": s.usuario.id, "nombre": s.usuario.nombre},
         "parcela": {"id": sec.parcela.id, "nombre": sec.parcela.nombre},
         "sector": {"id": sec.id, "nombre": sec.nombre, "valvula": sec.valvula, "area_m2": sec.area_m2},
         "cultivo": {"id": sec.etapa.cultivo.id, "nombre": sec.etapa.cultivo.nombre, "etapa": sec.etapa.nombre},
         "clima": {"id": s.clima.id, "nombre": s.clima.nombre},
         "sistema": {"id": s.sistema.id, "nombre": s.sistema.nombre, "tipo": s.sistema.tipo},
         "microcontrolador": {"id": s.micro.id, "nombre": s.micro.nombre},
         "litros_necesarios": s.litros_necesarios, "duracion_min": s.duracion_min,
         "alcanza_reserva": None if s.litros_necesarios is None else s.reserva_tanque_l >= s.litros_necesarios}
    if completa:
        d["calculo"] = None if s.eto_mm is None else {
            "eto_mm": s.eto_mm, "kc": s.kc, "etc_mm": s.etc_mm, "lluvia_mm": s.clima.lluvia_mm,
            "lluvia_efectiva_pct": s.lluvia_efectiva_pct, "lluvia_efectiva_mm": s.lluvia_efectiva_mm,
            "riego_neto_mm": s.riego_neto_mm, "riego_bruto_mm": s.riego_bruto_mm,
            "eficiencia_pct": s.sistema.eficiencia_pct, "area_m2": sec.area_m2,
            "litros_necesarios": s.litros_necesarios, "caudal_total_lh": s.caudal_total_lh,
            "duracion_min": s.duracion_min, "humedad_inicial_pct": s.humedad_inicial_pct,
            "deficit_pct": 100.0 if s.deficit_pct is None else s.deficit_pct,
            "humedad_ideal_pct": sec.etapa.cultivo.humedad_ideal_pct,
            "umbral_tanque_pct": s.umbral_tanque_pct, "metodo_eto": s.metodo_eto}
        d["microcontrolador"] = micro(s.micro)
        d["alertas"] = [{"id": a.id, "tipo": a.tipo, "minuto": a.minuto, "mensaje": a.mensaje,
                         "creada_en": iso(a.creada_en), "leida": a.leida_en is not None} for a in s.alertas]
    return d


def lectura(x: Lectura) -> dict:
    return {"minuto": x.minuto, "litros_usados": x.litros_usados, "nivel_tanque_l": x.nivel_tanque_l,
            "humedad_suelo_pct": x.humedad_suelo_pct, "temperatura_c": x.temperatura_c,
            "caudal_lmin": x.caudal_lmin}
