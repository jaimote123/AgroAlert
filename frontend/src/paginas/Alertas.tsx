/*
  AgroAlert - Centro de notificaciones (F13)
  Todas mis alertas con filtros por tipo, parcela, estado de lectura y fechas.
*/
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, consulta } from '../api/cliente'
import { fecha } from '../api/formato'
import type { Alerta, Pagina, Parcela, TipoAlerta } from '../api/tipos'
import { NOMBRE_ALERTA } from '../api/tipos'
import { Aviso, Cargando, Letrero, Paginador, Panel, Vacio, useDatos } from '../componentes/comunes'
import { useAlertas } from '../contexto/Alertas'

const VACIOS = { tipo: '', parcela_id: '', leida: '', desde: '', hasta: '' }

export function Alertas() {
  const { refrescar } = useAlertas()
  const [f, setF] = useState(VACIOS)
  const [pagina, setPagina] = useState(1)
  const parcelas = useDatos<Parcela[]>('/api/parcelas')
  const { datos, error, cargando, recargar } = useDatos<Pagina<Alerta>>(`/api/alertas${consulta({ ...f, pagina })}`)

  const filtrar = (campo: keyof typeof VACIOS, v: string) => { setF({ ...f, [campo]: v }); setPagina(1) }
  const leer = async (id: number) => { await api.post(`/api/alertas/${id}/leer`); void recargar(); void refrescar() }
  const leerTodas = async () => { await api.post('/api/alertas/leer-todas'); void recargar(); void refrescar() }

  return (
    <>
      <Letrero icono="campana" extra={<button className="btn btn-light" onClick={() => void leerTodas()}>Marcar todas como leídas</button>}>
        Notificaciones
      </Letrero>
      <Panel>
        <div className="row g-2 align-items-end mb-3">
          <div className="col-6 col-md-2">
            <label className="form-label small" htmlFor="a-tipo">Tipo</label>
            <select id="a-tipo" className="form-select" value={f.tipo} onChange={(e) => filtrar('tipo', e.target.value)}>
              <option value="">Todos</option>
              {(Object.keys(NOMBRE_ALERTA) as TipoAlerta[]).map((t) => <option key={t} value={t}>{NOMBRE_ALERTA[t]}</option>)}
            </select>
          </div>
          <div className="col-6 col-md-3">
            <label className="form-label small" htmlFor="a-parcela">Parcela</label>
            <select id="a-parcela" className="form-select" value={f.parcela_id} onChange={(e) => filtrar('parcela_id', e.target.value)}>
              <option value="">Todas</option>
              {parcelas.datos?.filter((p) => p.editable).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
          </div>
          <div className="col-6 col-md-2">
            <label className="form-label small" htmlFor="a-leida">Lectura</label>
            <select id="a-leida" className="form-select" value={f.leida} onChange={(e) => filtrar('leida', e.target.value)}>
              <option value="">Todas</option><option value="false">Sin leer</option><option value="true">Leídas</option>
            </select>
          </div>
          <div className="col-6 col-md-2">
            <label className="form-label small" htmlFor="a-desde">Desde</label>
            <input id="a-desde" type="date" className="form-control" value={f.desde} onChange={(e) => filtrar('desde', e.target.value)} />
          </div>
          <div className="col-6 col-md-2">
            <label className="form-label small" htmlFor="a-hasta">Hasta</label>
            <input id="a-hasta" type="date" className="form-control" value={f.hasta} onChange={(e) => filtrar('hasta', e.target.value)} />
          </div>
          <div className="col-6 col-md-1">
            <button className="btn btn-outline-light w-100" onClick={() => { setF(VACIOS); setPagina(1) }} title="Quitar filtros">×</button>
          </div>
        </div>
        <Aviso>{error}</Aviso>
        {cargando && !datos ? <Cargando /> : datos && (datos.total === 0 ? <Vacio icono="campana">No hay alertas con esos filtros.</Vacio> : (
          <>
            {datos.filas.map((a) => (
              <div key={a.id} className={`d-flex flex-wrap gap-2 justify-content-between align-items-center p-2 mb-2 alerta-${a.tipo}`}
                style={{ background: a.leida ? 'rgba(255,244,214,.04)' : 'rgba(245,166,35,.12)' }}>
                <div>
                  <strong>{NOMBRE_ALERTA[a.tipo]}</strong> · {a.parcela.nombre} · {a.sector.nombre}
                  {!a.leida && <span className="estado estado-PAUSADA ms-2">Nueva</span>}
                  <div className="small">{a.mensaje}</div>
                  <div className="small text-crema-suave">{fecha(a.creada_en)} · minuto {a.minuto}</div>
                </div>
                <div className="d-flex gap-2">
                  {!a.leida && <button className="btn btn-sm btn-outline-light" onClick={() => void leer(a.id)}>Marcar leída</button>}
                  <Link className="btn btn-sm btn-info" to={`/simulaciones/${a.simulacion_id}`}>Ver simulación</Link>
                </div>
              </div>
            ))}
            <Paginador total={datos.total} pagina={pagina} porPagina={datos.por_pagina} alCambiar={setPagina} />
          </>
        ))}
      </Panel>
    </>
  )
}
