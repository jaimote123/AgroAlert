/*
  AgroAlert - Una simulación: animación, sensores, cálculo y alertas (F10, F11, F12)
  ---------------------------------------------------------------------------
  Cómo funciona la reproducción:
   1. Se trae la "película" completa (todas las lecturas que guardó el backend).
   2. Un reloj avanza el minuto según la velocidad (x1 = tiempo real, x60 = una
      hora por minuto) y la escena se dibuja con la lectura de ese minuto.
   3. Cada poco, y siempre que se llega al minuto de una alerta, se le avisa al
      backend en qué minuto va (POST /avance). El backend guarda el avance y
      devuelve las alertas nuevas, que salen en pantalla y en el navegador.
  Si alguien que no es el dueño la abre (por ejemplo el docente), solo ve lo
  que ya pasó, sin controles.
  Lo que pasa aquí queda en el campo: el tanque de la parcela baja de verdad y
  el sector se queda con la humedad que le dejó el riego.
*/
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/cliente'
import { duracion, fecha, horaMas, num } from '../api/formato'
import type { Alerta, Estado, Lectura, Microcontrolador, Series, Simulacion as Sim } from '../api/tipos'
import { NOMBRE_ALERTA } from '../api/tipos'
import { Aviso, Cargando, Dato, EstadoSim, Letrero, Panel, confirmar, useErrores } from '../componentes/comunes'
import { Escena } from '../componentes/Escena'
import { aspectoSuelo, pctTanque } from '../componentes/Finca'
import { COLORES, GraficaLecturas } from '../componentes/Graficas'
import { PixelIcono } from '../componentes/PixelIcono'
import { useAlertas } from '../contexto/Alertas'
import { useSesion } from '../contexto/Sesion'

const FINALES: Estado[] = ['TERMINADA', 'AGUA_AGOTADA', 'DETENIDA']
const TICK_MS = 200

/** La última lectura cuyo minuto ya pasó */
function lecturaEn(lecturas: Lectura[], minuto: number) {
  let elegida = lecturas[0]
  for (const l of lecturas) { if (l.minuto <= minuto) elegida = l; else break }
  return elegida
}

export function Simulacion() {
  const { id } = useParams()
  const navegar = useNavigate()
  const { velocidades } = useSesion()
  const { anunciar } = useAlertas()
  const err = useErrores()

  const [sim, setSim] = useState<Sim | null>(null)
  const [serie, setSerie] = useState<Series | null>(null)
  const [minuto, setMinuto] = useState(0)
  const [corriendo, setCorriendo] = useState(false)
  const [velocidad, setVelocidad] = useState(60)
  const enviado = useRef({ minuto: -1, cuando: 0, ocupado: false })

  const cargar = useCallback(async () => {
    try {
      const s = await api.get<Sim>(`/api/simulaciones/${id}`)
      const se = await api.get<Series>(`/api/simulaciones/${id}/series?todo=${s.editable}`)
      setSim(s)
      setSerie(se)
      setMinuto(s.minuto_actual)
      enviado.current.minuto = s.minuto_actual
      setCorriendo(s.estado === 'EN_CURSO' && s.editable)
    } catch (e) { err.mostrar(e) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  useEffect(() => { void cargar() }, [cargar])
  useEffect(() => { if (velocidades.length) setVelocidad(velocidades[velocidades.length - 1]) }, [velocidades])

  const fin = sim?.minuto_fin ?? 0
  const proximaAlerta = useMemo(() => {
    const ya = new Set(sim?.alertas?.map((a) => a.tipo))
    return serie?.alertas.filter((a) => !ya.has(a.tipo)).map((a) => a.minuto).sort((a, b) => a - b)[0] ?? Infinity
  }, [serie, sim])

  // Le cuenta al backend en qué minuto va y muestra las alertas que salgan
  const avisarAvance = useCallback(async (m: number, forzar = false) => {
    const e = enviado.current
    if (!sim || e.ocupado || (!forzar && m <= e.minuto)) return
    e.ocupado = true
    try {
      const r = await api.post<{ estado: Estado; minuto_actual: number; alertas_nuevas: Alerta[] }>(
        `/api/simulaciones/${sim.id}/avance`, { minuto: m })
      e.minuto = r.minuto_actual
      e.cuando = Date.now()
      if (r.alertas_nuevas.length) {
        anunciar(r.alertas_nuevas)
        setSim((s) => s && { ...s, alertas: [...(s.alertas ?? []), ...r.alertas_nuevas] })
      }
      if (FINALES.includes(r.estado)) {
        setCorriendo(false)
        setSim((s) => s && { ...s, estado: r.estado, minuto_actual: r.minuto_actual })
      }
    } catch (ex) {
      setCorriendo(false)
      err.mostrar(ex)
    } finally {
      e.ocupado = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sim?.id, anunciar])

  // El reloj de la reproducción
  useEffect(() => {
    if (!corriendo) return
    const t = window.setInterval(() => {
      setMinuto((m) => Math.min(m + (velocidad * TICK_MS) / 60000, fin))
    }, TICK_MS)
    return () => window.clearInterval(t)
  }, [corriendo, velocidad, fin])

  useEffect(() => {
    if (!corriendo) return
    const entero = Math.floor(minuto)
    const e = enviado.current
    if (entero > e.minuto && (Date.now() - e.cuando > 1500 || entero >= proximaAlerta || entero >= fin)) {
      void avisarAvance(entero)
    }
  }, [minuto, corriendo, proximaAlerta, fin, avisarAvance])

  const accion = async (que: 'iniciar' | 'pausar' | 'detener') => {
    if (!sim) return
    if (que === 'detener' && !confirmar('¿Detener el riego aquí? La simulación quedará como detenida.')) return
    err.limpiar()
    try {
      if (que !== 'iniciar') {
        setCorriendo(false)
        await avisarAvance(Math.floor(minuto))
      }
      const r = await api.post<Sim | { simulacion: Sim; alertas_nuevas: Alerta[] }>(`/api/simulaciones/${sim.id}/${que}`)
      const nueva = 'simulacion' in r ? r.simulacion : r
      if ('alertas_nuevas' in r && r.alertas_nuevas.length) anunciar(r.alertas_nuevas)
      setSim(nueva)
      if (que === 'iniciar') {
        if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission()
        // si el tanque o el suelo cambiaron desde el cálculo, el backend lo rehízo: se trae la película nueva
        await cargar()
      }
      if (que === 'detener') await cargar()
    } catch (ex) { err.mostrar(ex) }
  }

  const repetir = async () => {
    try {
      const r = await api.post<Sim>(`/api/simulaciones/${sim!.id}/repetir`)
      navegar(`/simulaciones/${r.id}`)
    } catch (ex) { err.mostrar(ex) }
  }
  const eliminar = async () => {
    if (!confirmar('¿Eliminar esta simulación con sus lecturas y alertas?')) return
    try { await api.del(`/api/simulaciones/${sim!.id}`); navegar('/datos') } catch (ex) { err.mostrar(ex) }
  }

  if (!sim || !serie) return err.general ? <Aviso>{err.general}</Aviso> : <Cargando />

  const c = sim.calculo
  const lect = serie.lecturas.length ? lecturaEn(serie.lecturas, minuto) : null
  const visibles = serie.lecturas.filter((l) => l.minuto <= minuto)
  const reserva = sim.reserva_tanque_l
  const capacidad = sim.tanque_capacidad_l || reserva
  const nivelPct = pctTanque(lect?.nivel_tanque_l ?? (lect ? reserva - lect.litros_usados : reserva), capacidad)
  const humedad = lect?.humedad_suelo_pct ?? c?.humedad_inicial_pct ?? 30
  const ideal = c?.humedad_ideal_pct ?? 70
  const suelo = aspectoSuelo(humedad, ideal)
  const avance = fin ? Math.min(minuto / fin, 1) : sim.estado === 'TERMINADA' ? 1 : 0
  const horaInicio = new Date(sim.hora_inicio)
  const hora = horaInicio.getHours() + horaInicio.getMinutes() / 60 + minuto / 60
  const regando = (corriendo || sim.estado === 'EN_CURSO') && minuto < fin && !FINALES.includes(sim.estado)
  const micro = sim.microcontrolador as Microcontrolador
  const pin = (codigo: string) => micro.sensores?.find((s) => s.codigo === codigo)?.pin
  const alertasVistas = serie.alertas.filter((a) => sim.alertas?.some((x) => x.tipo === a.tipo))

  return (
    <>
      <Letrero icono="gota" extra={<EstadoSim estado={sim.estado} />}>
        Simulación n.º {sim.id} · {sim.parcela.nombre} · {sim.sector.nombre}
      </Letrero>
      <Aviso>{err.general}</Aviso>
      {!sim.editable && <Aviso tipo="info">Simulación de {sim.usuario.nombre}. Puede verla, pero solo su dueño la controla.</Aviso>}

      <div className="row g-3">
        <div className="col-lg-8">
          <Panel className="mb-3">
            <div className="escena-envoltura">
              <Escena titulo={`Riego de ${sim.sector.nombre}`} tanquePct={nivelPct} hora={hora % 24} sectores={[{
                id: sim.sector.id, nombre: sim.sector.nombre, valvula: sim.sector.valvula,
                sistemaTipo: sim.sistema.tipo, sistemaNombre: sim.sistema.nombre, regando,
                humedad: suelo.humedad, vigor: suelo.vigor,
                etiqueta: regando ? `Regando ${Math.round(avance * 100)} %` : undefined,
                marca: sim.estado === 'TERMINADA' ? 'ok' : sim.estado === 'AGUA_AGOTADA' ? 'agua' : nivelPct < (c?.umbral_tanque_pct ?? 20) ? 'bajo' : null,
              }]} />
            </div>
            <div className="d-flex justify-content-between small mt-2 flex-wrap gap-2">
              <span>Minuto {Math.floor(minuto)} de {fin} · hora simulada {horaMas(sim.hora_inicio, minuto)}</span>
              <span>Tiempo restante: <strong>{duracion(Math.max(fin - minuto, 0))}</strong></span>
            </div>
            <div className="progress mt-1" role="progressbar" aria-label="Avance del riego" aria-valuenow={Math.round(avance * 100)} aria-valuemin={0} aria-valuemax={100}>
              <div className="progress-bar" style={{ width: `${avance * 100}%` }} />
            </div>

            {sim.editable && (
              <div className="d-flex flex-wrap gap-2 align-items-center mt-3">
                {(sim.estado === 'CALCULADA' || sim.estado === 'PAUSADA') && (
                  <button className="btn btn-primary btn-lg" onClick={() => void accion('iniciar')}>
                    <PixelIcono nombre="gota" tam={18} />{sim.estado === 'PAUSADA' ? 'Reanudar' : 'Iniciar riego'}
                  </button>
                )}
                {sim.estado === 'EN_CURSO' && <button className="btn btn-warning btn-lg" onClick={() => void accion('pausar')}>Pausar</button>}
                {['CALCULADA', 'EN_CURSO', 'PAUSADA'].includes(sim.estado) && (
                  <button className="btn btn-danger" onClick={() => void accion('detener')}>Detener</button>
                )}
                {['CALCULADA', 'EN_CURSO', 'PAUSADA'].includes(sim.estado) && (
                  <div className="btn-group ms-auto" role="group" aria-label="Velocidad">
                    {velocidades.map((v) => (
                      <button key={v} className={`btn btn-sm ${v === velocidad ? 'btn-info' : 'btn-outline-light'}`} onClick={() => setVelocidad(v)}>x{v}</button>
                    ))}
                  </div>
                )}
                {FINALES.includes(sim.estado) && (
                  <>
                    <button className="btn btn-info" onClick={() => void repetir()}>Regar otra vez</button>
                    <span className="small text-crema-suave">Arranca con el agua que quedó en el tanque y la humedad que tenga el suelo.</span>
                  </>
                )}
              </div>
            )}
          </Panel>

          <Panel titulo="Sensores simulados" icono="engranaje" extra={<span className="small text-crema-suave">{micro.nombre} · lee cada {micro.frecuencia_lectura_s} s</span>}>
            <div className="row g-2">
              {[
                { t: 'Humedad del suelo', v: lect?.humedad_suelo_pct, u: '%', d: 1, c: 'humedad_suelo', i: 'planta' as const },
                { t: 'Temperatura', v: lect?.temperatura_c, u: '°C', d: 1, c: 'temperatura', i: 'sol' as const },
                { t: 'Caudal', v: lect?.caudal_lmin, u: 'L/min', d: 2, c: 'caudal', i: 'gota' as const },
                { t: 'Nivel del tanque', v: lect?.nivel_tanque_l, u: 'L', d: 0, c: 'nivel_tanque', i: 'tanque' as const },
              ].map((x) => (
                <div className="col-6 col-md-3" key={x.c}>
                  <div className="sensor h-100">
                    <div className="small d-flex gap-1 align-items-center"><PixelIcono nombre={x.i} tam={14} />{x.t}</div>
                    <div className="valor">{x.v == null ? '—' : num(x.v, x.d)} <span className="small">{x.u}</span></div>
                    <div className="small text-crema-suave">{pin(x.c) ? `Pin ${pin(x.c)}` : 'Sin sensor'}</div>
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          <div className="row g-3">
            <div className="col-md-6">
              <Panel titulo="Nivel del tanque" icono="tanque" className="mb-0">
                <GraficaLecturas lecturas={visibles} alertas={alertasVistas} unidad="Litros" alto={200} minimo={0} maximo={capacidad}
                  lineas={[{ nombre: 'Tanque', campo: 'nivel_tanque_l', color: COLORES.agua, relleno: true }]} />
              </Panel>
            </div>
            <div className="col-md-6">
              <Panel titulo="Humedad del suelo" icono="planta" className="mb-0">
                <GraficaLecturas lecturas={visibles} alertas={alertasVistas} unidad="%" alto={200} minimo={0} maximo={100}
                  limite={{ valor: ideal, texto: `Ideal ${num(ideal)} %` }}
                  lineas={[{ nombre: 'Humedad', campo: 'humedad_suelo_pct', color: COLORES.pasto }]} />
              </Panel>
            </div>
          </div>
        </div>

        <div className="col-lg-4">
          <Panel titulo="Resultado" icono="documento">
            <div className="row g-2 mb-2">
              <div className="col-6"><Dato etiqueta="Agua necesaria" valor={num(sim.litros_necesarios, 1)} unidad="L" icono="gota" /></div>
              <div className="col-6"><Dato etiqueta="Duración" valor={duracion(sim.duracion_min)} /></div>
              <div className="col-6"><Dato etiqueta={`Tanque al empezar (de ${num(capacidad)} L)`} valor={num(reserva)} unidad="L" icono="tanque" /></div>
              <div className="col-6"><Dato etiqueta="¿Alcanza?" valor={sim.alcanza_reserva ? 'Sí' : 'No'} icono={sim.alcanza_reserva ? 'check' : 'alerta'} /></div>
            </div>
            {c && (
              <div className="formula small">
                <div>ETo ({c.metodo_eto === 'penman' ? 'Penman-Monteith' : 'Hargreaves'}) = {num(c.eto_mm, 2)} mm/día</div>
                <div>ETc = {num(c.eto_mm, 2)} × {num(c.kc, 2)} = {num(c.etc_mm, 2)} mm</div>
                <div>Pe = {num(c.lluvia_mm, 1)} × {num(c.lluvia_efectiva_pct)} % = {num(c.lluvia_efectiva_mm, 2)} mm</div>
                <div>Suelo al empezar: {num(c.humedad_inicial_pct, 1)} % (ideal {num(c.humedad_ideal_pct)} %) → déficit {num(c.deficit_pct)} %</div>
                <div>Neto = máx(ETc − Pe, 0) × {num(c.deficit_pct)} % = {num(c.riego_neto_mm, 2)} mm</div>
                <div>Bruto = neto ÷ {num(c.eficiencia_pct)} % = {num(c.riego_bruto_mm, 2)} mm</div>
                <div>Litros = {num(c.riego_bruto_mm, 2)} × {num(c.area_m2, 1)} m² = {num(c.litros_necesarios, 1)} L</div>
                <div>Duración = litros ÷ {num(c.caudal_total_lh, 1)} L/h = {duracion(c.duracion_min)}</div>
              </div>
            )}
          </Panel>

          <Panel titulo="Datos" icono="planta">
            <ul className="list-unstyled small mb-0">
              <li><strong>Cultivo:</strong> {sim.cultivo.nombre} · {sim.cultivo.etapa}</li>
              <li><strong>Clima:</strong> {sim.clima.nombre}</li>
              <li><strong>Sistema:</strong> {sim.sistema.nombre}</li>
              <li><strong>Válvula:</strong> {sim.sector.valvula} · {num(sim.sector.area_m2, 1)} m²</li>
              <li><strong>Inicio:</strong> {fecha(sim.hora_inicio)}</li>
              <li><strong>Hecha por:</strong> {sim.usuario.nombre}</li>
            </ul>
          </Panel>

          <Panel titulo="Alertas" icono="campana">
            {!sim.alertas?.length ? <p className="small text-crema-suave mb-0">Todavía no ha salido ninguna alerta.</p> : (
              sim.alertas.map((a) => (
                <div key={a.id} className={`small p-2 mb-2 alerta-${a.tipo}`} style={{ background: 'rgba(255,244,214,.06)' }}>
                  <strong>{NOMBRE_ALERTA[a.tipo]}</strong> · minuto {a.minuto}<br />{a.mensaje}
                </div>
              ))
            )}
          </Panel>

          <div className="d-grid gap-2">
            <Link className="btn btn-info" to={`/graficas?sim=${sim.id}`}><PixelIcono nombre="grafica" tam={16} />Ver todas las gráficas</Link>
            <Link className="btn btn-light" to={`/informe?sim=${sim.id}`}><PixelIcono nombre="documento" tam={16} />Informe PDF o Word</Link>
            {sim.editable && <button className="btn btn-outline-light" onClick={() => void eliminar()}>Eliminar simulación</button>}
          </div>
        </div>
      </div>
    </>
  )
}
