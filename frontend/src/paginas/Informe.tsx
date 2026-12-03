/*
  AgroAlert - Informe de riego (F17, F18, wireframe 6)
  A la izquierda, cómo quedará el documento; a la derecha, qué incluir y en
  qué formato descargarlo. El archivo lo arma el backend en Python.
*/
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../api/cliente'
import { duracion, fecha, num } from '../api/formato'
import type { Pagina, Series, Simulacion } from '../api/tipos'
import { NOMBRE_ALERTA, NOMBRE_ESTADO } from '../api/tipos'
import { Aviso, Cargando, Letrero, Panel, Vacio, useDatos, useErrores } from '../componentes/comunes'
import { GraficaLecturas } from '../componentes/Graficas'
import { PixelIcono } from '../componentes/PixelIcono'

interface Historial { id: number; formato: 'PDF' | 'WORD'; generado_en: string; simulacion_id: number; parcela: string; sector: string }

const SECCIONES = [
  { id: 'graficas', nombre: 'Gráficas' },
  { id: 'alertas', nombre: 'Alertas' },
  { id: 'lecturas', nombre: 'Tabla de lecturas de los sensores' },
]

export function Informe() {
  const [params, setParams] = useSearchParams()
  const lista = useDatos<Pagina<Simulacion>>('/api/simulaciones?por_pagina=50')
  const historial = useDatos<Historial[]>('/api/informes')
  const [simId, setSimId] = useState<number | null>(Number(params.get('sim')) || null)
  const [secciones, setSecciones] = useState(['graficas', 'alertas', 'lecturas'])
  const [bajando, setBajando] = useState<'' | 'pdf' | 'word'>('')
  const err = useErrores()
  const calculadas = (lista.datos?.filas ?? []).filter((s) => s.estado !== 'PENDIENTE')

  useEffect(() => { if (!simId && calculadas.length) setSimId(calculadas[0].id) }, [calculadas, simId])
  const detalle = useDatos<Simulacion>(simId ? `/api/simulaciones/${simId}` : null)
  const serie = useDatos<Series>(simId ? `/api/simulaciones/${simId}/series` : null)

  const descargar = async (formato: 'pdf' | 'word') => {
    if (!simId) return
    err.limpiar()
    setBajando(formato)
    try {
      await api.descargar(`/api/simulaciones/${simId}/informe`, { formato, secciones },
        `AgroAlert_informe_${simId}.${formato === 'pdf' ? 'pdf' : 'docx'}`)
      void historial.recargar()
    } catch (ex) { err.mostrar(ex) } finally { setBajando('') }
  }
  const alternar = (id: string) => setSecciones((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]))

  if (lista.cargando) return <Cargando />
  if (!calculadas.length) return <><Letrero icono="documento">Informe de riego</Letrero><Panel><Vacio icono="documento">Calcule una simulación para generar su informe.</Vacio></Panel></>
  const s = detalle.datos
  const c = s?.calculo

  return (
    <>
      <Letrero icono="documento">Informe de riego</Letrero>
      <div className="row g-3">
        <div className="col-lg-8">
          <Panel titulo="Vista previa" icono="documento" className="h-100 mb-0">
            {!s ? <Cargando /> : (
              <div style={{ background: '#fff', color: '#2b1d14', padding: '1.5rem', border: '3px solid #2b1d14', maxHeight: 640, overflow: 'auto' }}>
                <h2 style={{ color: '#5B3A29' }} className="text-center">AgroAlert</h2>
                <h3 style={{ color: '#5B3A29' }}>Informe de riego · {s.parcela.nombre} · {s.sector.nombre}</h3>
                <p className="small">Simulación n.º {s.id} · {NOMBRE_ESTADO[s.estado]} · inicio {fecha(s.hora_inicio)}</p>
                <h5 style={{ color: '#5B3A29' }}>1. Parcela y sector</h5>
                <p className="small mb-2">{s.cultivo.nombre} ({s.cultivo.etapa}) · {num(s.sector.area_m2, 1)} m² · {s.sector.valvula}</p>
                <h5 style={{ color: '#5B3A29' }}>2. Clima, sistema y microcontrolador</h5>
                <p className="small mb-2">{s.clima.nombre} · {s.sistema.nombre} · {s.microcontrolador.nombre} · tanque de {num(s.reserva_tanque_l)} L</p>
                <h5 style={{ color: '#5B3A29' }}>3. Cálculo paso a paso</h5>
                {c && (
                  <table className="table table-sm small" style={{ ['--bs-table-color' as string]: '#2b1d14' }}>
                    <tbody>
                      <tr><td>ETo</td><td>{num(c.eto_mm, 2)} mm/día</td></tr>
                      <tr><td>ETc = ETo × Kc ({num(c.kc, 2)})</td><td>{num(c.etc_mm, 2)} mm</td></tr>
                      <tr><td>Riego neto / bruto</td><td>{num(c.riego_neto_mm, 2)} / {num(c.riego_bruto_mm, 2)} mm</td></tr>
                      <tr><td>Agua necesaria</td><td>{num(c.litros_necesarios, 1)} L</td></tr>
                      <tr><td>Duración</td><td>{duracion(c.duracion_min)}</td></tr>
                    </tbody>
                  </table>
                )}
                {secciones.includes('graficas') && serie.datos && serie.datos.lecturas.length > 1 && (
                  <>
                    <h5 style={{ color: '#5B3A29' }}>Gráficas</h5>
                    <div style={{ background: '#5B3A29', padding: '.5rem' }}>
                      <GraficaLecturas lecturas={serie.datos.lecturas} alertas={serie.datos.alertas} unidad="Litros" alto={170} minimo={0}
                        lineas={[{ nombre: 'Tanque', campo: 'nivel_tanque_l', color: '#3FA7E0', relleno: true }]} />
                    </div>
                    <p className="small mt-1">+ humedad del suelo, litros usados, temperatura y caudal</p>
                  </>
                )}
                {secciones.includes('alertas') && (
                  <>
                    <h5 style={{ color: '#5B3A29' }}>Alertas</h5>
                    {s.alertas?.length ? <ul className="small">{s.alertas.map((a) => <li key={a.id}>{NOMBRE_ALERTA[a.tipo]} (minuto {a.minuto}): {a.mensaje}</li>)}</ul>
                      : <p className="small">Todavía no ha salido ninguna alerta.</p>}
                  </>
                )}
                {secciones.includes('lecturas') && <><h5 style={{ color: '#5B3A29' }}>Lecturas de los sensores</h5><p className="small">Tabla con hasta 25 lecturas.</p></>}
              </div>
            )}
          </Panel>
        </div>
        <div className="col-lg-4">
          <Panel titulo="Opciones" icono="engranaje">
            <label className="form-label" htmlFor="i-sim">Simulación</label>
            <select id="i-sim" className="form-select mb-3" value={simId ?? ''} onChange={(e) => { setSimId(Number(e.target.value)); setParams({ sim: e.target.value }) }}>
              {calculadas.map((x) => <option key={x.id} value={x.id}>N.º {x.id} · {x.parcela.nombre} · {x.sector.nombre}</option>)}
            </select>
            <fieldset className="mb-3">
              <legend className="form-label fs-6">Incluir</legend>
              <div className="form-check"><input className="form-check-input" type="checkbox" checked disabled id="i-base" />
                <label className="form-check-label" htmlFor="i-base">Datos y cálculo paso a paso (siempre)</label></div>
              {SECCIONES.map((x) => (
                <div className="form-check" key={x.id}>
                  <input className="form-check-input" type="checkbox" id={`i-${x.id}`} checked={secciones.includes(x.id)} onChange={() => alternar(x.id)} />
                  <label className="form-check-label" htmlFor={`i-${x.id}`}>{x.nombre}</label>
                </div>
              ))}
            </fieldset>
            <Aviso>{err.general}</Aviso>
            <div className="d-grid gap-2">
              <button className="btn btn-primary btn-lg" onClick={() => void descargar('pdf')} disabled={!!bajando}>
                <PixelIcono nombre="documento" tam={18} />{bajando === 'pdf' ? 'Generando...' : 'Descargar PDF'}
              </button>
              <button className="btn btn-info btn-lg" onClick={() => void descargar('word')} disabled={!!bajando}>
                <PixelIcono nombre="documento" tam={18} />{bajando === 'word' ? 'Generando...' : 'Descargar Word'}
              </button>
            </div>
          </Panel>
          <Panel titulo="Informes que he generado" icono="cofre">
            {!historial.datos?.length ? <p className="small text-crema-suave mb-0">Todavía ninguno.</p> : (
              <ul className="list-unstyled small mb-0">
                {historial.datos.slice(0, 8).map((h) => (
                  <li key={h.id} className="mb-1">{h.formato} · n.º {h.simulacion_id} · {h.parcela} · {h.sector}<br /><span className="text-crema-suave">{fecha(h.generado_en)}</span></li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </>
  )
}
