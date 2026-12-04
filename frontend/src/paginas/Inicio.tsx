/*
  AgroAlert - Inicio / panel principal (wireframe 1)
  Mapa de riego por sectores, estado de cada zona y accesos directos.
  El mapa muestra el campo como está ahora: el agua que le queda al tanque de
  la parcela y la humedad de cada sector (que se va secando con los días).
*/
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { duracion, num } from '../api/formato'
import type { Estado, Parcela, Sector } from '../api/tipos'
import { Cargando, Dato, EstadoSim, Panel, Vacio, Aviso, useDatos } from '../componentes/comunes'
import { Escena, type SectorEscena } from '../componentes/Escena'
import { aspectoSuelo, estadoSuelo, HumedadSector, pctTanque, TanqueParcela } from '../componentes/Finca'
import { PixelIcono } from '../componentes/PixelIcono'
import { useSesion } from '../contexto/Sesion'

interface Tablero { parcelas: Parcela[]; conteo: Partial<Record<Estado, number>>; total: number }

/** Cómo se ve un sector en el mapa: su humedad guardada y si se está regando */
export function sectorParaEscena(s: Sector): SectorEscena {
  const u = s.ultima
  const ideal = s.cultivo.humedad_ideal_pct
  const base = {
    id: s.id, nombre: s.nombre, valvula: s.valvula, sistemaTipo: s.sistema.tipo, sistemaNombre: s.sistema.nombre,
    ...aspectoSuelo(s.humedad_pct, ideal),
  }
  const avance = u?.minuto_fin ? u.minuto_actual / u.minuto_fin : 0
  if (u?.estado === 'EN_CURSO') return { ...base, regando: true, etiqueta: `Regando ${Math.round(avance * 100)} %`, marca: null }
  if (u?.estado === 'PAUSADA') return { ...base, regando: false, etiqueta: 'Pausado', marca: null }
  if (s.humedad_pct == null) return { ...base, regando: false, etiqueta: 'Sin riego', marca: null }
  const estado = estadoSuelo(s.humedad_pct, ideal)
  return {
    ...base, regando: false, etiqueta: `Suelo ${Math.round(s.humedad_pct)} %`,
    marca: estado === 'HUMEDO' ? 'ok' : estado === 'SECO' ? 'bajo' : null,
  }
}

export function Inicio() {
  const { usuario, puede } = useSesion()
  const navegar = useNavigate()
  const { datos, error, cargando, recargar } = useDatos<Tablero>('/api/tablero')
  const [parcelaId, setParcelaId] = useState<number | null>(null)
  const [sectorId, setSectorId] = useState<number | null>(null)
  const [permiso, setPermiso] = useState(() => ('Notification' in window ? Notification.permission : 'denied'))

  useEffect(() => {
    if (datos?.parcelas.length && parcelaId === null) setParcelaId(datos.parcelas[0].id)
  }, [datos, parcelaId])

  if (cargando && !datos) return <Cargando />
  if (error) return <Aviso>{error}</Aviso>
  if (!datos) return null

  const parcela = datos.parcelas.find((p) => p.id === parcelaId) ?? datos.parcelas[0]
  const sector = parcela?.sectores.find((s) => s.id === sectorId)
  const c = datos.conteo

  const activarAvisos = async () => {
    if ('Notification' in window) setPermiso(await Notification.requestPermission())
  }

  return (
    <>
      <div className="d-flex flex-wrap justify-content-between align-items-end gap-2 mb-2">
        <div>
          <h1 className="mb-1">¡Hola, {usuario?.nombre.split(' ')[0]}!</h1>
          <p className="text-crema-suave mb-3">El mapa de sectores y el estado del riego en una sola vista.</p>
        </div>
        {datos.parcelas.length > 1 && (
          <select className="form-select w-auto mb-3" value={parcela?.id} aria-label="Parcela"
            onChange={(e) => { setParcelaId(Number(e.target.value)); setSectorId(null) }}>
            {datos.parcelas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
        )}
      </div>

      {!parcela ? (
        <Panel>
          <Vacio icono="tractor">
            <p>Todavía no tiene parcelas. Cree una y divídala en sectores para empezar a simular.</p>
            {puede('parcelas.gestionar') && <Link className="btn btn-primary" to="/parcelas"><PixelIcono nombre="planta" tam={18} />Crear mi primera parcela</Link>}
          </Vacio>
        </Panel>
      ) : (
        <div className="row g-3">
          <div className="col-lg-8">
            <Panel titulo={`Mapa de riego · ${parcela.nombre}`} icono="mapa" className="h-100 mb-0">
              {parcela.sectores.length === 0 ? (
                <Vacio>Esta parcela no tiene sectores. <Link to="/parcelas">Agregue la zona A</Link>.</Vacio>
              ) : (
                <>
                  <div className="escena-envoltura">
                    <Escena titulo={`Mapa de riego de ${parcela.nombre}`} sectores={parcela.sectores.map(sectorParaEscena)}
                      tanquePct={pctTanque(parcela.tanque_nivel_l, parcela.tanque_capacidad_l)}
                      alClicSector={(id) => setSectorId(id === sectorId ? null : id)} />
                  </div>
                  <p className="small text-crema-suave mt-2 mb-0">Toque un sector para ver su detalle.</p>
                </>
              )}
            </Panel>
          </div>
          <div className="col-lg-4">
            <Panel titulo="Estado del riego" icono="valvula" className="h-100 mb-0">
              <div className="mb-3">
                <TanqueParcela parcela={parcela} puedeLlenar={puede('simulaciones.usar')} alCambiar={() => void recargar()} />
              </div>
              {parcela.sectores.map((s) => {
                const u = s.ultima
                const avance = u?.minuto_fin ? (u.minuto_actual / u.minuto_fin) * 100 : 0
                return (
                  <div key={s.id} className="mb-3">
                    <div className="d-flex justify-content-between align-items-center gap-2 mb-1">
                      <span><strong>{s.nombre}</strong> <span className="small text-crema-suave">{s.cultivo.nombre}</span></span>
                      {u && (u.estado === 'EN_CURSO' || u.estado === 'PAUSADA') && <EstadoSim estado={u.estado} />}
                    </div>
                    <HumedadSector humedad={s.humedad_pct} ideal={s.cultivo.humedad_ideal_pct} />
                    {u?.estado === 'EN_CURSO' && (
                      <>
                        <div className="progress mt-1" role="progressbar" aria-valuenow={Math.round(avance)} aria-valuemin={0} aria-valuemax={100}>
                          <div className="progress-bar" style={{ width: `${avance}%` }} />
                        </div>
                        <div className="small mt-1">Tiempo restante: {duracion((u.minuto_fin ?? 0) - u.minuto_actual)} · <Link to={`/simulaciones/${u.id}`}>ver</Link></div>
                      </>
                    )}
                  </div>
                )
              })}
              <hr />
              <div className="small d-flex align-items-center gap-2 flex-wrap">
                <PixelIcono nombre="campana" tam={16} />
                Alerta de fin de riego: {permiso === 'granted' ? <strong>activada</strong> : (
                  <button className="btn btn-sm btn-warning" onClick={() => void activarAvisos()}>Activar avisos del navegador</button>
                )}
              </div>
            </Panel>
          </div>
        </div>
      )}

      {sector && (
        <Panel titulo={`${sector.nombre} · ${sector.valvula}`} icono="planta" className="mt-3"
          extra={<button className="btn-cerrar-x" onClick={() => setSectorId(null)} aria-label="Cerrar detalle">×</button>}>
          <div className="row g-2">
            <div className="col-6 col-md-3"><Dato etiqueta="Cultivo" valor={sector.cultivo.nombre} icono="planta" /></div>
            <div className="col-6 col-md-3"><Dato etiqueta={`Etapa (Kc ${num(sector.etapa.kc, 2)})`} valor={sector.etapa.nombre} /></div>
            <div className="col-6 col-md-3"><Dato etiqueta="Sistema" valor={sector.sistema.nombre} icono="gota" /></div>
            <div className="col-6 col-md-3"><Dato etiqueta="Área" valor={num(sector.area_m2, 1)} unidad="m²" /></div>
          </div>
          <div className="mt-3">
            <HumedadSector humedad={sector.humedad_pct} ideal={sector.cultivo.humedad_ideal_pct} />
            {sector.humedad_pct != null && !!sector.perdida_pct_dia && (
              <div className="small text-crema-suave mt-1">
                El cultivo consume unos {num(sector.perdida_pct_dia)} puntos de humedad por día: si no se riega, el suelo se va secando.
              </div>
            )}
          </div>
          <div className="d-flex gap-2 mt-3 flex-wrap">
            {puede('simulaciones.usar') && <button className="btn btn-primary" onClick={() => navegar(`/simular?sector=${sector.id}`)}><PixelIcono nombre="gota" tam={16} />Regar este sector</button>}
            {sector.ultima && <Link className="btn btn-info" to={`/simulaciones/${sector.ultima.id}`}>Ver último riego</Link>}
          </div>
        </Panel>
      )}

      <div className="row g-3 mt-1">
        <div className="col-md-4">
          <button className="btn btn-primary btn-grande" onClick={() => navegar(sector ? `/simular?sector=${sector.id}` : '/simular')} disabled={!puede('simulaciones.usar')}>
            <PixelIcono nombre="gota" tam={22} />Nuevo riego
          </button>
        </div>
        <div className="col-md-4"><Link className="btn btn-light btn-grande" to="/datos"><PixelIcono nombre="documento" tam={22} />Ver datos</Link></div>
        <div className="col-md-4"><Link className="btn btn-light btn-grande" to="/informe"><PixelIcono nombre="documento" tam={22} />Generar informe</Link></div>
      </div>

      <div className="row g-3 mt-1">
        <div className="col-6 col-md-3"><Dato etiqueta="Simulaciones" valor={datos.total} icono="grafica" /></div>
        <div className="col-6 col-md-3"><Dato etiqueta="Terminadas" valor={c.TERMINADA ?? 0} icono="check" /></div>
        <div className="col-6 col-md-3"><Dato etiqueta="Agua agotada" valor={c.AGUA_AGOTADA ?? 0} icono="alerta" /></div>
        <div className="col-6 col-md-3"><Dato etiqueta="En curso o pausadas" valor={(c.EN_CURSO ?? 0) + (c.PAUSADA ?? 0)} icono="valvula" /></div>
      </div>
    </>
  )
}
