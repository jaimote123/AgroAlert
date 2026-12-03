/*
  AgroAlert - Comparación de sistemas de riego (F16)
  Mismo sector y mismo clima con dos o más sistemas: cuánta agua y cuánto
  tiempo gasta cada uno, y cuál se recomienda (el que menos agua gasta).
*/
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { api } from '../api/cliente'
import { duracion, num } from '../api/formato'
import type { Clima, Parcela, ResultadoCalculo, SistemaRiego } from '../api/tipos'
import { Aviso, Campo, Cargando, Letrero, Panel, Vacio, useDatos, useErrores } from '../componentes/comunes'
import { COLORES, GraficaBarras } from '../componentes/Graficas'
import { PixelIcono } from '../componentes/PixelIcono'

interface Comparacion { filas: ResultadoCalculo[]; recomendado_id: number; ahorro_litros: number }

export function Comparar() {
  const parcelas = useDatos<Parcela[]>('/api/parcelas')
  const climas = useDatos<Clima[]>('/api/climas')
  const sistemas = useDatos<SistemaRiego[]>('/api/sistemas-riego')
  const [sectorId, setSectorId] = useState('')
  const [climaId, setClimaId] = useState('')
  const [reserva, setReserva] = useState('1000')
  const [elegidos, setElegidos] = useState<number[]>([])
  const [res, setRes] = useState<Comparacion | null>(null)
  const err = useErrores()

  const sectores = useMemo(() => (parcelas.datos ?? []).filter((p) => p.editable)
    .flatMap((p) => p.sectores.map((s) => ({ ...s, parcela: p.nombre }))), [parcelas.datos])
  useEffect(() => { if (sectores.length && !sectorId) setSectorId(String(sectores[0].id)) }, [sectores, sectorId])
  useEffect(() => { if (climas.datos?.length && !climaId) setClimaId(String(climas.datos[0].id)) }, [climas.datos, climaId])
  useEffect(() => { if (sistemas.datos && !elegidos.length) setElegidos(sistemas.datos.map((s) => s.id)) }, [sistemas.datos, elegidos.length])

  const comparar = async (e: FormEvent) => {
    e.preventDefault()
    err.limpiar()
    try {
      setRes(await api.post<Comparacion>('/api/calculo/comparar', {
        sector_id: Number(sectorId), clima_id: Number(climaId), sistemas: elegidos, reserva_tanque_l: Number(reserva) || 0,
      }))
    } catch (ex) { setRes(null); err.mostrar(ex) }
  }
  const alternar = (id: number) => setElegidos((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]))

  if (parcelas.cargando || climas.cargando || sistemas.cargando) return <Cargando />
  if (!sectores.length) return <><Letrero icono="balanza">Comparar sistemas</Letrero><Panel><Vacio>Primero cree una parcela con sectores.</Vacio></Panel></>
  const mejor = res?.filas.find((f) => f.sistema.id === res.recomendado_id)

  return (
    <>
      <Letrero icono="balanza">Comparar sistemas de riego</Letrero>
      <div className="row g-3">
        <div className="col-lg-4">
          <Panel titulo="Qué comparar" icono="planta" className="h-100 mb-0">
            <form onSubmit={comparar} noValidate>
              <Aviso>{err.general}</Aviso>
              <Campo id="c-sector" etiqueta="Sector" icono="planta" error={err.campos.sector_id}>
                <select id="c-sector" className="form-select" value={sectorId} onChange={(e) => setSectorId(e.target.value)}>
                  {sectores.map((s) => <option key={s.id} value={s.id}>{s.parcela} · {s.nombre} ({s.cultivo.nombre})</option>)}
                </select>
              </Campo>
              <Campo id="c-clima" etiqueta="Clima" icono="sol" error={err.campos.clima_id}>
                <select id="c-clima" className="form-select" value={climaId} onChange={(e) => setClimaId(e.target.value)}>
                  {climas.datos?.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                </select>
              </Campo>
              <Campo id="c-reserva" etiqueta="Agua en el tanque (L)" icono="tanque" error={err.campos.reserva_tanque_l}>
                <input id="c-reserva" type="number" min={1} className="form-control" value={reserva} onChange={(e) => setReserva(e.target.value)} />
              </Campo>
              <fieldset className="mb-3">
                <legend className="form-label fs-6">Sistemas (dos o más)</legend>
                {sistemas.datos?.map((s) => (
                  <div className="form-check" key={s.id}>
                    <input className="form-check-input" type="checkbox" id={`s-${s.id}`} checked={elegidos.includes(s.id)} onChange={() => alternar(s.id)} />
                    <label className="form-check-label" htmlFor={`s-${s.id}`}>{s.nombre} · {num(s.eficiencia_pct)} %</label>
                  </div>
                ))}
                {err.campos.sistemas && <div className="invalid-feedback d-block">Escoja al menos dos sistemas.</div>}
              </fieldset>
              <button className="btn btn-primary btn-grande" disabled={elegidos.length < 2}><PixelIcono nombre="balanza" tam={20} />Comparar</button>
            </form>
          </Panel>
        </div>
        <div className="col-lg-8">
          <Panel titulo="Resultado" icono="grafica" className="h-100 mb-0">
            {!res ? <Vacio icono="balanza">Escoja el sector, el clima y los sistemas, y oprima Comparar.</Vacio> : (
              <>
                {mejor && (
                  <Aviso tipo="ok">
                    Se recomienda <strong>{mejor.sistema.nombre}</strong>: gasta {num(mejor.litros_necesarios, 1)} L en {duracion(mejor.duracion_min)}
                    {res.ahorro_litros > 0 && <> y ahorra hasta {num(res.ahorro_litros, 1)} L frente al que más gasta</>}.
                  </Aviso>
                )}
                <div className="row g-3">
                  <div className="col-md-6">
                    <GraficaBarras unidad="Litros" alto={220} etiquetas={res.filas.map((f) => f.sistema.nombre)}
                      series={[{ nombre: 'Litros', valores: res.filas.map((f) => f.litros_necesarios), colores: res.filas.map((f) => (f.sistema.id === res.recomendado_id ? COLORES.pasto : COLORES.agua)) }]} />
                  </div>
                  <div className="col-md-6">
                    <GraficaBarras unidad="Minutos" alto={220} etiquetas={res.filas.map((f) => f.sistema.nombre)}
                      series={[{ nombre: 'Minutos', valores: res.filas.map((f) => Math.round(f.duracion_min)), colores: COLORES.naranja }]} />
                  </div>
                </div>
                <div className="table-responsive mt-3">
                  <table className="table table-striped">
                    <thead><tr><th>Sistema</th><th>Eficiencia</th><th>Litros</th><th>Duración</th><th>Caudal total</th><th>¿Alcanza el tanque?</th></tr></thead>
                    <tbody>
                      {res.filas.map((f) => (
                        <tr key={f.sistema.id}>
                          <td>{f.sistema.id === res.recomendado_id && <PixelIcono nombre="check" tam={14} />} {f.sistema.nombre}</td>
                          <td>{num(f.sistema.eficiencia_pct)} %</td>
                          <td>{num(f.litros_necesarios, 1)} L</td>
                          <td>{duracion(f.duracion_min)}</td>
                          <td>{num(f.caudal_total_lh, 1)} L/h</td>
                          <td>{f.alcanza_reserva ? 'Sí' : `No (faltan ${num(f.litros_necesarios - f.reserva_l)} L)`}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Panel>
        </div>
      </div>
    </>
  )
}
