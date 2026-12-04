/*
  AgroAlert - Parcelas y sectores (F5)
  Cada parcela se divide en sectores (zona A, B, C...) con su válvula, su
  cultivo y su sistema de riego. El backend no deja que los sectores pasen
  el área de la parcela.
  Cada parcela tiene su tanque (lo comparten los sectores) y cada sector
  muestra la humedad que le dejó el último riego, ya descontado lo que se secó.
*/
import { useState, type FormEvent } from 'react'
import { api } from '../api/cliente'
import { num } from '../api/formato'
import type { Cultivo, Parcela, Sector, SistemaRiego, TipoSuelo } from '../api/tipos'
import { Aviso, Campo, Cargando, Letrero, Panel, Vacio, Ventana, confirmar, useDatos, useErrores } from '../componentes/comunes'
import { EtiquetaSuelo, TanqueParcela } from '../componentes/Finca'
import { PixelIcono } from '../componentes/PixelIcono'
import { useSesion } from '../contexto/Sesion'

function VentanaParcela({ parcela, suelos, alCerrar, alGuardar }: {
  parcela: Parcela | null; suelos: TipoSuelo[]; alCerrar: () => void; alGuardar: () => void
}) {
  const [f, setF] = useState({
    nombre: parcela?.nombre ?? '', area_m2: String(parcela?.area_m2 ?? ''),
    tipo_suelo_id: String(parcela?.tipo_suelo.id ?? suelos[2]?.id ?? ''), ubicacion: parcela?.ubicacion ?? '',
    tanque_capacidad_l: String(parcela?.tanque_capacidad_l ?? '1000'),
  })
  const err = useErrores()
  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    err.limpiar()
    const cuerpo = {
      ...f, area_m2: f.area_m2 === '' ? null : Number(f.area_m2), tipo_suelo_id: Number(f.tipo_suelo_id), ubicacion: f.ubicacion || null,
      tanque_capacidad_l: f.tanque_capacidad_l === '' ? null : Number(f.tanque_capacidad_l),
    }
    try {
      if (parcela) await api.put(`/api/parcelas/${parcela.id}`, cuerpo)
      else await api.post('/api/parcelas', cuerpo)
      alGuardar()
    } catch (ex) { err.mostrar(ex) }
  }
  return (
    <Ventana titulo={parcela ? 'Editar parcela' : 'Nueva parcela'} icono="mapa" alCerrar={alCerrar}
      pie={<><button className="btn btn-light" onClick={alCerrar}>Cancelar</button><button className="btn btn-primary" form="f-parcela">Guardar</button></>}>
      <form id="f-parcela" onSubmit={guardar} noValidate>
        <Aviso>{err.general}</Aviso>
        <Campo id="p-nombre" etiqueta="Nombre de la parcela" error={err.campos.nombre}>
          <input id="p-nombre" className={`form-control ${err.campos.nombre ? 'is-invalid' : ''}`} value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} autoFocus />
        </Campo>
        <div className="row">
          <div className="col-sm-6">
            <Campo id="p-area" etiqueta="Área (m²)" error={err.campos.area_m2}>
              <input id="p-area" type="number" min={0} step="any" className={`form-control ${err.campos.area_m2 ? 'is-invalid' : ''}`} value={f.area_m2} onChange={(e) => setF({ ...f, area_m2: e.target.value })} />
            </Campo>
          </div>
          <div className="col-sm-6">
            <Campo id="p-suelo" etiqueta="Tipo de suelo" error={err.campos.tipo_suelo_id}>
              <select id="p-suelo" className="form-select" value={f.tipo_suelo_id} onChange={(e) => setF({ ...f, tipo_suelo_id: e.target.value })}>
                {suelos.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
              </select>
            </Campo>
          </div>
        </div>
        <Campo id="p-tanque" etiqueta="Capacidad del tanque (litros)" icono="tanque" error={err.campos.tanque_capacidad_l}
          ayuda={parcela ? `Ahora tiene ${num(parcela.tanque_nivel_l)} L. Si lo achica, el agua que no quepa se pierde.`
            : 'Lo comparten todos los sectores. La parcela nueva empieza con el tanque lleno.'}>
          <input id="p-tanque" type="number" min={1} step="any" inputMode="decimal"
            className={`form-control ${err.campos.tanque_capacidad_l ? 'is-invalid' : ''}`}
            value={f.tanque_capacidad_l} onChange={(e) => setF({ ...f, tanque_capacidad_l: e.target.value })} />
        </Campo>
        <Campo id="p-ubic" etiqueta="Ubicación (opcional)" error={err.campos.ubicacion}>
          <input id="p-ubic" className="form-control" value={f.ubicacion} onChange={(e) => setF({ ...f, ubicacion: e.target.value })} placeholder="Vereda, municipio" />
        </Campo>
      </form>
    </Ventana>
  )
}

function VentanaSector({ parcela, sector, cultivos, sistemas, alCerrar, alGuardar }: {
  parcela: Parcela; sector: Sector | null; cultivos: Cultivo[]; sistemas: SistemaRiego[]; alCerrar: () => void; alGuardar: () => void
}) {
  const letra = String.fromCharCode(65 + parcela.sectores.length)
  const libre = parcela.area_m2 - parcela.area_sectores_m2 + (sector?.area_m2 ?? 0)
  const cultivoInicial = cultivos.find((c) => c.id === sector?.cultivo.id) ?? cultivos[0]
  const [cultivoId, setCultivoId] = useState(String(cultivoInicial?.id ?? ''))
  const [f, setF] = useState({
    nombre: sector?.nombre ?? `Zona ${letra}`, valvula: sector?.valvula ?? `Válvula ${letra}`,
    area_m2: String(sector?.area_m2 ?? (libre > 0 ? libre : '')),
    cultivo_etapa_id: String(sector?.etapa.id ?? cultivoInicial?.etapas[0]?.id ?? ''),
    sistema_riego_id: String(sector?.sistema.id ?? sistemas[0]?.id ?? ''),
  })
  const err = useErrores()
  const cultivo = cultivos.find((c) => c.id === Number(cultivoId))

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    err.limpiar()
    const cuerpo = {
      ...f, area_m2: f.area_m2 === '' ? null : Number(f.area_m2), cultivo_etapa_id: Number(f.cultivo_etapa_id),
      sistema_riego_id: Number(f.sistema_riego_id), orden: sector?.orden ?? parcela.sectores.length + 1,
    }
    try {
      if (sector) await api.put(`/api/sectores/${sector.id}`, cuerpo)
      else await api.post(`/api/parcelas/${parcela.id}/sectores`, cuerpo)
      alGuardar()
    } catch (ex) { err.mostrar(ex) }
  }

  return (
    <Ventana titulo={sector ? `Editar ${sector.nombre}` : `Nuevo sector en ${parcela.nombre}`} icono="valvula" alCerrar={alCerrar}
      pie={<><button className="btn btn-light" onClick={alCerrar}>Cancelar</button><button className="btn btn-primary" form="f-sector">Guardar</button></>}>
      <form id="f-sector" onSubmit={guardar} noValidate>
        <Aviso>{err.general}</Aviso>
        <div className="row">
          <div className="col-sm-6">
            <Campo id="s-nombre" etiqueta="Nombre del sector" error={err.campos.nombre}>
              <input id="s-nombre" className={`form-control ${err.campos.nombre ? 'is-invalid' : ''}`} value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} />
            </Campo>
          </div>
          <div className="col-sm-6">
            <Campo id="s-valvula" etiqueta="Válvula" error={err.campos.valvula}>
              <input id="s-valvula" className={`form-control ${err.campos.valvula ? 'is-invalid' : ''}`} value={f.valvula} onChange={(e) => setF({ ...f, valvula: e.target.value })} />
            </Campo>
          </div>
        </div>
        <Campo id="s-area" etiqueta="Área del sector (m²)" error={err.campos.area_m2} ayuda={`Quedan ${num(libre, 2)} m² libres en la parcela.`}>
          <input id="s-area" type="number" min={0} step="any" className={`form-control ${err.campos.area_m2 ? 'is-invalid' : ''}`} value={f.area_m2} onChange={(e) => setF({ ...f, area_m2: e.target.value })} />
        </Campo>
        <div className="row">
          <div className="col-sm-6">
            <Campo id="s-cultivo" etiqueta="Cultivo" icono="planta">
              <select id="s-cultivo" className="form-select" value={cultivoId} onChange={(e) => {
                setCultivoId(e.target.value)
                const c = cultivos.find((x) => x.id === Number(e.target.value))
                setF({ ...f, cultivo_etapa_id: String(c?.etapas[0]?.id ?? '') })
              }}>
                {cultivos.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </select>
            </Campo>
          </div>
          <div className="col-sm-6">
            <Campo id="s-etapa" etiqueta="Etapa del cultivo" error={err.campos.cultivo_etapa_id}>
              <select id="s-etapa" className="form-select" value={f.cultivo_etapa_id} onChange={(e) => setF({ ...f, cultivo_etapa_id: e.target.value })}>
                {cultivo?.etapas.map((et) => <option key={et.id} value={et.id}>{et.nombre} · Kc {num(et.kc, 2)}</option>)}
              </select>
            </Campo>
          </div>
        </div>
        <Campo id="s-sistema" etiqueta="Sistema de riego instalado" icono="gota" error={err.campos.sistema_riego_id}>
          <select id="s-sistema" className="form-select" value={f.sistema_riego_id} onChange={(e) => setF({ ...f, sistema_riego_id: e.target.value })}>
            {sistemas.map((s) => <option key={s.id} value={s.id}>{s.nombre} · {num(s.eficiencia_pct)} %</option>)}
          </select>
        </Campo>
      </form>
    </Ventana>
  )
}

export function Parcelas() {
  const { puede } = useSesion()
  const parcelas = useDatos<Parcela[]>('/api/parcelas')
  const suelos = useDatos<TipoSuelo[]>('/api/tipos-suelo')
  const cultivos = useDatos<Cultivo[]>('/api/cultivos')
  const sistemas = useDatos<SistemaRiego[]>('/api/sistemas-riego')
  const [editParcela, setEditParcela] = useState<Parcela | null | 'nueva'>(null)
  const [editSector, setEditSector] = useState<{ parcela: Parcela; sector: Sector | null } | null>(null)
  const [error, setError] = useState('')

  const listo = () => { setEditParcela(null); setEditSector(null); void parcelas.recargar() }
  const borrar = async (ruta: string, que: string) => {
    if (!confirmar(`¿Eliminar ${que}? También se borran sus simulaciones.`)) return
    try { await api.del(ruta); setError(''); void parcelas.recargar() } catch (e) { setError(e instanceof Error ? e.message : '') }
  }

  if (parcelas.cargando && !parcelas.datos) return <Cargando />
  const gestionar = puede('parcelas.gestionar')

  return (
    <>
      <Letrero icono="planta" extra={gestionar && <button className="btn btn-primary" onClick={() => setEditParcela('nueva')}><PixelIcono nombre="planta" tam={16} />Nueva parcela</button>}>
        Parcelas y sectores
      </Letrero>
      <Aviso>{error || parcelas.error}</Aviso>
      {!parcelas.datos?.length && <Panel><Vacio icono="tractor">Todavía no hay parcelas.</Vacio></Panel>}
      {parcelas.datos?.map((p) => {
        const ocupado = (p.area_sectores_m2 / p.area_m2) * 100
        return (
          <Panel key={p.id} titulo={p.nombre} icono="mapa" extra={p.editable && gestionar && (
            <div className="d-flex gap-2 flex-wrap">
              <button className="btn btn-sm btn-primary" onClick={() => setEditSector({ parcela: p, sector: null })} disabled={ocupado >= 100}>+ Sector</button>
              <button className="btn btn-sm btn-light" onClick={() => setEditParcela(p)}>Editar</button>
              <button className="btn btn-sm btn-outline-light" onClick={() => void borrar(`/api/parcelas/${p.id}`, `la parcela ${p.nombre}`)}>Eliminar</button>
            </div>
          )}>
            <p className="small mb-2">
              {num(p.area_m2, 2)} m² · suelo {p.tipo_suelo.nombre.toLowerCase()}{p.ubicacion ? ` · ${p.ubicacion}` : ''}
              {!p.editable && <> · de <strong>{p.dueno.nombre}</strong></>}
            </p>
            <div className="progress mb-3" title="Área ocupada por sectores" role="progressbar" aria-label="Área ocupada por sectores" aria-valuenow={Math.round(ocupado)} aria-valuemin={0} aria-valuemax={100}>
              <div className="progress-bar" style={{ width: `${Math.min(ocupado, 100)}%` }} />
            </div>
            <p className="small text-crema-suave">Sectores: {num(p.area_sectores_m2, 2)} de {num(p.area_m2, 2)} m² ({num(ocupado, 0)} %)</p>
            <div className="mb-3">
              <TanqueParcela parcela={p} puedeLlenar={p.editable && puede('simulaciones.usar')} alCambiar={() => void parcelas.recargar()} />
            </div>
            {p.sectores.length === 0 ? <Vacio>Sin sectores. Agregue la zona A.</Vacio> : (
              <div className="table-responsive">
                <table className="table table-striped">
                  <thead><tr><th>Sector</th><th>Válvula</th><th>Cultivo</th><th>Etapa (Kc)</th><th>Sistema</th><th>Área</th><th>Humedad del suelo</th>{p.editable && gestionar && <th />}</tr></thead>
                  <tbody>
                    {p.sectores.map((s) => (
                      <tr key={s.id}>
                        <td><strong>{s.nombre}</strong></td><td>{s.valvula}</td><td>{s.cultivo.nombre}</td>
                        <td>{s.etapa.nombre} ({num(s.etapa.kc, 2)})</td><td>{s.sistema.nombre}</td><td>{num(s.area_m2, 1)} m²</td>
                        <td className="text-nowrap">
                          {s.humedad_pct != null && <span className="me-1">{num(s.humedad_pct, 1)} %</span>}
                          <EtiquetaSuelo humedad={s.humedad_pct} ideal={s.cultivo.humedad_ideal_pct} />
                        </td>
                        {p.editable && gestionar && (
                          <td className="text-nowrap">
                            <button className="btn btn-sm btn-light me-1" onClick={() => setEditSector({ parcela: p, sector: s })}>Editar</button>
                            <button className="btn btn-sm btn-outline-light" onClick={() => void borrar(`/api/sectores/${s.id}`, `el ${s.nombre}`)}>Eliminar</button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        )
      })}
      {editParcela && suelos.datos && (
        <VentanaParcela parcela={editParcela === 'nueva' ? null : editParcela} suelos={suelos.datos} alCerrar={() => setEditParcela(null)} alGuardar={listo} />
      )}
      {editSector && cultivos.datos && sistemas.datos && (
        <VentanaSector {...editSector} cultivos={cultivos.datos} sistemas={sistemas.datos} alCerrar={() => setEditSector(null)} alGuardar={listo} />
      )}
    </>
  )
}
