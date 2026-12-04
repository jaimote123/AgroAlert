/*
  AgroAlert - Ingreso de datos de la simulación (F9, wireframe 2)
  ---------------------------------------------------------------------------
  Cinco campos y un botón para calcular el riego. El agua no se escribe: sale
  del tanque de la parcela, y el riego depende de la humedad que tiene el
  suelo del sector ahora (si se regó hace poco, pide menos agua o nada).
  A la derecha, el resumen del cálculo se actualiza solo (el backend lo
  calcula sin guardar nada). Al oprimir "Calcular riego" se registra la
  simulación (PENDIENTE), se calcula (CALCULADA) y se abre su pantalla.
*/
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../api/cliente'
import { ahoraLocal, duracion, horaMas, num } from '../api/formato'
import type { Clima, Microcontrolador, Parcela, Previsualizacion, Simulacion, SistemaRiego } from '../api/tipos'
import { Aviso, Campo, Cargando, Letrero, Panel, Vacio, useDatos, useErrores } from '../componentes/comunes'
import { HumedadSector, TanqueParcela } from '../componentes/Finca'
import { PixelIcono } from '../componentes/PixelIcono'
import { useSesion } from '../contexto/Sesion'

const VACIO = { sector_id: '', clima_id: '', sistema_riego_id: '', microcontrolador_id: '', hora_inicio: '' }

export function NuevaSimulacion() {
  const navegar = useNavigate()
  const [params] = useSearchParams()
  const parcelas = useDatos<Parcela[]>('/api/parcelas')
  const climas = useDatos<Clima[]>('/api/climas')
  const sistemas = useDatos<SistemaRiego[]>('/api/sistemas-riego')
  const micros = useDatos<Microcontrolador[]>('/api/microcontroladores')
  const [f, setF] = useState({ ...VACIO, hora_inicio: ahoraLocal() })
  const { puede } = useSesion()
  const [resumen, setResumen] = useState<Previsualizacion | null>(null)
  const [errorResumen, setErrorResumen] = useState('')
  const [enviando, setEnviando] = useState(false)
  const err = useErrores()

  const misSectores = useMemo(
    () => (parcelas.datos ?? []).filter((p) => p.editable).flatMap((p) => p.sectores.map((s) => ({ ...s, parcela: p.nombre, finca: p }))),
    [parcelas.datos])

  // Valores por defecto: el sector que llegó en la dirección, el primer clima y la primera placa
  useEffect(() => {
    if (!misSectores.length || f.sector_id) return
    const pedido = Number(params.get('sector'))
    const s = misSectores.find((x) => x.id === pedido) ?? misSectores[0]
    setF((v) => ({ ...v, sector_id: String(s.id), sistema_riego_id: String(s.sistema.id) }))
  }, [misSectores, params, f.sector_id])
  useEffect(() => {
    if (climas.datos?.length && !f.clima_id) setF((v) => ({ ...v, clima_id: String(climas.datos![0].id) }))
  }, [climas.datos, f.clima_id])
  useEffect(() => {
    if (micros.datos?.length && !f.microcontrolador_id) setF((v) => ({ ...v, microcontrolador_id: String(micros.datos![0].id) }))
  }, [micros.datos, f.microcontrolador_id])

  // Resumen en vivo: espera medio segundo después del último cambio (o de llenar el tanque)
  useEffect(() => {
    if (!f.sector_id || !f.clima_id || !f.sistema_riego_id) { setResumen(null); return }
    const t = setTimeout(async () => {
      try {
        setResumen(await api.post<Previsualizacion>('/api/calculo/previsualizar', {
          sector_id: Number(f.sector_id), clima_id: Number(f.clima_id), sistema_riego_id: Number(f.sistema_riego_id),
          hora_inicio: f.hora_inicio || null,
        }))
        setErrorResumen('')
      } catch (e) {
        setResumen(null)
        setErrorResumen(e instanceof Error ? e.message : '')
      }
    }, 450)
    return () => clearTimeout(t)
  }, [f, parcelas.datos])

  const cambiar = (campo: keyof typeof VACIO, valor: string) => {
    setF((v) => {
      const nuevo = { ...v, [campo]: valor }
      if (campo === 'sector_id') {   // al cambiar de sector se propone su sistema instalado
        const s = misSectores.find((x) => x.id === Number(valor))
        if (s) nuevo.sistema_riego_id = String(s.sistema.id)
      }
      return nuevo
    })
  }

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    err.limpiar()
    setEnviando(true)
    try {
      const sim = await api.post<Simulacion>('/api/simulaciones', {
        sector_id: Number(f.sector_id) || 0, clima_id: Number(f.clima_id) || 0,
        sistema_riego_id: Number(f.sistema_riego_id) || 0, microcontrolador_id: Number(f.microcontrolador_id) || 0,
        hora_inicio: f.hora_inicio || null,
      })
      await api.post(`/api/simulaciones/${sim.id}/calcular`)
      navegar(`/simulaciones/${sim.id}`)
    } catch (ex) {
      err.mostrar(ex)
    } finally {
      setEnviando(false)
    }
  }

  if (parcelas.cargando || climas.cargando || sistemas.cargando || micros.cargando) return <Cargando />
  if (!misSectores.length) {
    return (
      <>
        <Letrero icono="gota">Ingresar datos</Letrero>
        <Panel><Vacio icono="tractor"><p>Para simular necesita una parcela con al menos un sector.</p>
          <Link className="btn btn-primary" to="/parcelas">Ir a parcelas y sectores</Link></Vacio></Panel>
      </>
    )
  }
  const sector = misSectores.find((s) => s.id === Number(f.sector_id))
  const tanqueVacio = !!sector && sector.finca.tanque_nivel_l <= 0
  const clase = (c: string) => `form-select ${err.campos[c] ? 'is-invalid' : ''}`

  return (
    <>
      <Letrero icono="gota">Ingresar datos</Letrero>
      <form onSubmit={enviar} noValidate className="row g-3">
        <div className="col-lg-8">
          <Panel titulo="Datos del riego" icono="planta" className="h-100 mb-0">
            <Aviso>{err.general}</Aviso>
            <div className="row">
              <div className="col-md-6">
                <Campo id="sector" etiqueta="Parcela y sector" icono="planta" error={err.campos.sector_id}
                  ayuda={sector && `${sector.cultivo.nombre} · ${sector.etapa.nombre} · ${num(sector.area_m2, 1)} m²`}>
                  <select id="sector" className={clase('sector_id')} value={f.sector_id} onChange={(e) => cambiar('sector_id', e.target.value)}>
                    {misSectores.map((s) => <option key={s.id} value={s.id}>{s.parcela} · {s.nombre}</option>)}
                  </select>
                </Campo>
              </div>
              <div className="col-md-6">
                <Campo id="clima" etiqueta="Clima" icono="sol" error={err.campos.clima_id}
                  ayuda={(() => { const c = climas.datos?.find((x) => x.id === Number(f.clima_id)); return c && `ETo hoy ≈ ${num(c.eto_mm, 2)} mm/día · lluvia ${num(c.lluvia_mm, 1)} mm` })()}>
                  <select id="clima" className={clase('clima_id')} value={f.clima_id} onChange={(e) => cambiar('clima_id', e.target.value)}>
                    {climas.datos?.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                  </select>
                </Campo>
              </div>
              <div className="col-md-6">
                <Campo id="sistema" etiqueta="Sistema de riego" icono="gota" error={err.campos.sistema_riego_id}
                  ayuda={sector && Number(f.sistema_riego_id) !== sector.sistema.id ? `Instalado en el sector: ${sector.sistema.nombre}` : undefined}>
                  <select id="sistema" className={clase('sistema_riego_id')} value={f.sistema_riego_id} onChange={(e) => cambiar('sistema_riego_id', e.target.value)}>
                    {sistemas.datos?.map((s) => <option key={s.id} value={s.id}>{s.nombre} ({num(s.eficiencia_pct)} %)</option>)}
                  </select>
                </Campo>
              </div>
              <div className="col-md-6">
                <Campo id="micro" etiqueta="Microcontrolador" icono="engranaje" error={err.campos.microcontrolador_id}>
                  <select id="micro" className={clase('microcontrolador_id')} value={f.microcontrolador_id} onChange={(e) => cambiar('microcontrolador_id', e.target.value)}>
                    {micros.datos?.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
                  </select>
                </Campo>
              </div>
              <div className="col-md-6">
                <Campo id="hora" etiqueta="Hora de inicio" icono="sol" error={err.campos.hora_inicio}
                  ayuda="La humedad del suelo se calcula para esta hora.">
                  <input id="hora" type="datetime-local" className={`form-control ${err.campos.hora_inicio ? 'is-invalid' : ''}`}
                    value={f.hora_inicio} onChange={(e) => cambiar('hora_inicio', e.target.value)} />
                </Campo>
              </div>
            </div>
            {sector && (
              <div className="row g-3 mb-3">
                <div className="col-md-6">
                  <TanqueParcela parcela={sector.finca} puedeLlenar={puede('simulaciones.usar')} alCambiar={() => void parcelas.recargar()} />
                </div>
                <div className="col-md-6">
                  <HumedadSector humedad={resumen?.humedad_actual_pct ?? sector.humedad_pct} ideal={sector.cultivo.humedad_ideal_pct} />
                  <div className="small text-crema-suave mt-1">
                    {resumen && !resumen.humedad_medida
                      ? 'Este sector nunca se ha regado: se toma la humedad base del suelo.'
                      : 'Lo que dejó el último riego, menos lo que el cultivo ha consumido desde entonces.'}
                  </div>
                </div>
              </div>
            )}
            <div className="row g-2">
              <div className="col-sm-6"><button className="btn btn-primary btn-grande" disabled={enviando || tanqueVacio}>
                <PixelIcono nombre="gota" tam={20} />{enviando ? 'Calculando...' : 'Calcular riego'}</button></div>
              <div className="col-sm-6"><button type="button" className="btn btn-light btn-grande"
                onClick={() => { err.limpiar(); setF({ ...VACIO, hora_inicio: ahoraLocal() }) }}>Limpiar</button></div>
            </div>
          </Panel>
        </div>

        <div className="col-lg-4">
          <Panel titulo="Resumen del cálculo" icono="documento" className="h-100 mb-0 panel-cielo">
            <p className="mb-2">Sector: <strong>{sector ? `${sector.parcela} · ${sector.nombre}` : '—'}</strong></p>
            {errorResumen && <Aviso tipo="naranja">{errorResumen}</Aviso>}
            {resumen?.riego_activo && (
              <Aviso tipo="naranja">
                Ahora se está regando {resumen.riego_activo.sector} (<Link to={`/simulaciones/${resumen.riego_activo.id}`}>simulación n.º {resumen.riego_activo.id}</Link>).
                Los sectores comparten el tanque: este riego podrá arrancar cuando ese termine.
              </Aviso>
            )}
            <p className="mb-2">Consumo: <strong>{resumen ? `${num(resumen.litros_necesarios, 1)} L` : '-- L'}</strong></p>
            <p className="mb-2">Duración: <strong>{resumen ? duracion(resumen.duracion_min) : '-- min'}</strong></p>
            <p className="mb-2">Hora de fin: <strong>{resumen && f.hora_inicio ? horaMas(f.hora_inicio, resumen.alcanza_reserva ? resumen.duracion_min : resumen.minutos_hasta_vaciar ?? 0) : '--:--'}</strong></p>
            {resumen && (
              <>
                <hr />
                <div className="formula small">
                  <div>ETo {num(resumen.eto_mm, 2)} mm × Kc {num(resumen.kc, 2)} = {num(resumen.etc_mm, 2)} mm</div>
                  <div>− lluvia efectiva {num(resumen.lluvia_efectiva_mm, 2)} mm{resumen.deficit_pct !== 100 && <> × déficit del suelo {num(resumen.deficit_pct)} %</>} = {num(resumen.riego_neto_mm, 2)} mm</div>
                  <div>÷ eficiencia {num(resumen.sistema.eficiencia_pct)} % = {num(resumen.riego_bruto_mm, 2)} mm</div>
                  <div>Caudal total {num(resumen.caudal_total_lh, 1)} L/h</div>
                </div>
                <div className="mt-3">
                  {resumen.reserva_l <= 0
                    ? <Aviso tipo="naranja">El tanque está vacío. Llénelo para poder regar.</Aviso>
                    : resumen.litros_necesarios === 0
                    ? <Aviso tipo="ok">{resumen.deficit_pct === 0
                        ? `El suelo ya está húmedo (${num(resumen.humedad_actual_pct, 1)} %, ideal ${num(resumen.humedad_ideal_pct)} %): no hace falta regar ahora.`
                        : 'La lluvia cubre lo que pide el cultivo: hoy no hace falta regar.'}</Aviso>
                    : resumen.alcanza_reserva
                      ? <Aviso tipo="ok">El tanque alcanza: tiene {num(resumen.reserva_l)} L y quedarán {num(resumen.reserva_l - resumen.litros_necesarios)} L.</Aviso>
                      : <Aviso tipo="naranja">El tanque no alcanza: faltan {num(resumen.litros_necesarios - resumen.reserva_l)} L. El agua se acabará a los {duracion(resumen.minutos_hasta_vaciar)}.</Aviso>}
                </div>
              </>
            )}
            <p className="small text-crema-suave mb-0">Se actualiza al cambiar los datos.</p>
          </Panel>
        </div>
      </form>
    </>
  )
}
