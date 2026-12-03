/*
  AgroAlert - Vista gráfica (F15, wireframe 4)
  Arriba: consumo de agua por sector (último riego de cada zona) y tres
  tarjetas con lo más importante. Abajo: las gráficas de la simulación escogida
  con el momento de cada alerta resaltado.
*/
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { duracion, fecha, num } from '../api/formato'
import type { Pagina, Parcela, Series, Simulacion } from '../api/tipos'
import { Aviso, Cargando, Dato, Letrero, Panel, Vacio, useDatos } from '../componentes/comunes'
import { COLORES, GraficaBarras, GraficaLecturas } from '../componentes/Graficas'

interface Tablero { parcelas: Parcela[] }

export function Graficas() {
  const [params, setParams] = useSearchParams()
  const lista = useDatos<Pagina<Simulacion>>('/api/simulaciones?por_pagina=50&orden=fecha&direccion=desc')
  const tablero = useDatos<Tablero>('/api/tablero')
  const [simId, setSimId] = useState<number | null>(Number(params.get('sim')) || null)
  const calculadas = (lista.datos?.filas ?? []).filter((s) => s.estado !== 'PENDIENTE')

  useEffect(() => {
    if (!simId && calculadas.length) setSimId(calculadas[0].id)
  }, [calculadas, simId])

  const serie = useDatos<Series>(simId ? `/api/simulaciones/${simId}/series` : null)
  const sim = calculadas.find((s) => s.id === simId)
  const elegir = (id: number) => { setSimId(id); setParams({ sim: String(id) }) }

  // Consumo del último riego de cada sector de la parcela de la simulación escogida
  const parcela = tablero.datos?.parcelas.find((p) => p.id === sim?.parcela.id) ?? tablero.datos?.parcelas[0]
  const conRiego = parcela?.sectores.filter((s) => s.ultima?.litros_necesarios != null) ?? []

  if (lista.cargando) return <Cargando />
  const s = serie.datos
  const ultima = s?.lecturas[s.lecturas.length - 1]

  return (
    <>
      <Letrero icono="grafica">Vista gráfica</Letrero>
      {!calculadas.length ? <Panel><Vacio icono="grafica">Cuando calcule una simulación, aquí verá sus gráficas.</Vacio></Panel> : (
        <>
          <div className="row g-3">
            <div className="col-lg-7">
              <Panel titulo={`Consumo de agua por sector${parcela ? ` · ${parcela.nombre}` : ''}`} icono="gota" className="h-100 mb-0">
                {conRiego.length ? (
                  <GraficaBarras unidad="Litros" alto={230} etiquetas={conRiego.map((x) => x.nombre)}
                    series={[{ nombre: 'Litros del último riego', valores: conRiego.map((x) => x.ultima!.litros_necesarios!), colores: conRiego.map((x) => (x.ultima!.estado === 'AGUA_AGOTADA' ? COLORES.rojo : COLORES.agua)) }]} />
                ) : <Vacio icono="gota">Los sectores de esta parcela todavía no tienen riegos.</Vacio>}
              </Panel>
            </div>
            <div className="col-lg-5">
              <Panel titulo="Simulación" icono="documento" className="h-100 mb-0">
                <label className="form-label" htmlFor="sim">Escoja la simulación</label>
                <select id="sim" className="form-select mb-3" value={simId ?? ''} onChange={(e) => elegir(Number(e.target.value))}>
                  {calculadas.map((x) => <option key={x.id} value={x.id}>N.º {x.id} · {x.parcela.nombre} · {x.sector.nombre} · {fecha(x.hora_inicio, false)}</option>)}
                </select>
                {sim && (
                  <div className="row g-2">
                    <div className="col-4"><Dato etiqueta="Consumo" valor={num(sim.litros_necesarios)} unidad="L" icono="gota" /></div>
                    <div className="col-4"><Dato etiqueta="Duración" valor={duracion(sim.duracion_min)} /></div>
                    <div className="col-4"><Dato etiqueta="Restante" valor={duracion(Math.max((s?.minuto_fin ?? 0) - (s?.minuto_actual ?? 0), 0))} /></div>
                  </div>
                )}
              </Panel>
            </div>
          </div>

          <Aviso>{serie.error}</Aviso>
          {serie.cargando && !s ? <Cargando /> : s && (
            s.lecturas.length <= 1 ? <Aviso tipo="info">Esta simulación todavía no se ha reproducido. Iníciela para ver cómo baja el tanque y sube la humedad.</Aviso> : (
              <div className="row g-3 mt-1">
                <div className="col-md-6">
                  <Panel titulo="Tiempo restante y nivel del tanque" icono="tanque" className="mb-0">
                    <GraficaLecturas lecturas={s.lecturas} alertas={s.alertas} unidad="Litros" minimo={0} maximo={s.reserva_tanque_l}
                      lineas={[{ nombre: 'Tanque', campo: 'nivel_tanque_l', color: COLORES.agua, relleno: true }]} />
                  </Panel>
                </div>
                <div className="col-md-6">
                  <Panel titulo="Humedad del suelo" icono="planta" className="mb-0">
                    <GraficaLecturas lecturas={s.lecturas} alertas={s.alertas} unidad="%" minimo={0} maximo={100}
                      limite={{ valor: s.humedad_ideal_pct, texto: `Ideal ${num(s.humedad_ideal_pct)} %` }}
                      lineas={[{ nombre: 'Humedad', campo: 'humedad_suelo_pct', color: COLORES.pasto }]} />
                  </Panel>
                </div>
                <div className="col-md-6">
                  <Panel titulo="Litros usados" icono="gota" className="mb-0">
                    <GraficaLecturas lecturas={s.lecturas} alertas={s.alertas} unidad="Litros"
                      lineas={[{ nombre: 'Litros usados', campo: 'litros_usados', color: COLORES.tierra, relleno: true }]} />
                  </Panel>
                </div>
                <div className="col-md-6">
                  <Panel titulo="Sensores: temperatura y caudal" icono="sol" className="mb-0">
                    <GraficaLecturas lecturas={s.lecturas} alertas={s.alertas} unidad="°C · L/min"
                      lineas={[{ nombre: 'Temperatura (°C)', campo: 'temperatura_c', color: COLORES.naranja },
                        { nombre: 'Caudal (L/min)', campo: 'caudal_lmin', color: COLORES.cielo }]} />
                  </Panel>
                </div>
                {ultima && (
                  <p className="small text-crema-suave">Las líneas naranjas punteadas marcan cada alerta. Última lectura: minuto {ultima.minuto}.</p>
                )}
              </div>
            )
          )}
        </>
      )}
    </>
  )
}
