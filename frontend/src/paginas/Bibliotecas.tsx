/*
  AgroAlert - Bibliotecas: cultivos, climas, sistemas de riego y
  microcontroladores (F5, F6, F7, F8)
  Los registros "del sistema" los ve todo el mundo; cada usuario puede crear
  los suyos propios. Solo se editan los que la API marca como editables.
*/
import { useState, type FormEvent } from 'react'
import { api } from '../api/cliente'
import { num } from '../api/formato'
import type { Clima, Cultivo, Microcontrolador, SistemaRiego, TipoRiego } from '../api/tipos'
import { NOMBRE_RIEGO } from '../api/tipos'
import { Aviso, Campo, Cargando, Letrero, Panel, Ventana, confirmar, useDatos, useErrores } from '../componentes/comunes'
import { PixelIcono, type NombreIcono } from '../componentes/PixelIcono'
import { useSesion } from '../contexto/Sesion'

type Pestana = 'cultivos' | 'climas' | 'sistemas' | 'micros'

/** Formulario sencillo a partir de una lista de campos */
interface DefCampo { clave: string; etiqueta: string; tipo?: 'texto' | 'numero' | 'lista'; opciones?: [string, string][]; ayuda?: string; ancho?: number }

function VentanaFormulario({ titulo, icono, campos, inicial, ruta, metodo, alCerrar, alGuardar }: {
  titulo: string; icono: NombreIcono; campos: DefCampo[]; inicial: Record<string, string>; ruta: string
  metodo: 'post' | 'put'; alCerrar: () => void; alGuardar: () => void
}) {
  const [f, setF] = useState(inicial)
  const err = useErrores()
  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    err.limpiar()
    const cuerpo = Object.fromEntries(campos.map((c) => [c.clave,
      c.tipo === 'numero' ? (f[c.clave] === '' ? null : Number(f[c.clave])) : (f[c.clave] || (c.clave === 'descripcion' ? null : ''))]))
    try { await api[metodo](ruta, cuerpo); alGuardar() } catch (ex) { err.mostrar(ex) }
  }
  return (
    <Ventana titulo={titulo} icono={icono} alCerrar={alCerrar}
      pie={<><button className="btn btn-light" onClick={alCerrar}>Cancelar</button><button className="btn btn-primary" form="f-bib">Guardar</button></>}>
      <form id="f-bib" onSubmit={guardar} noValidate className="row">
        <div className="col-12"><Aviso>{err.general}</Aviso></div>
        {campos.map((c) => (
          <div key={c.clave} className={`col-sm-${c.ancho ?? 12}`}>
            <Campo id={`b-${c.clave}`} etiqueta={c.etiqueta} error={err.campos[c.clave]} ayuda={c.ayuda}>
              {c.tipo === 'lista' ? (
                <select id={`b-${c.clave}`} className="form-select" value={f[c.clave]} onChange={(e) => setF({ ...f, [c.clave]: e.target.value })}>
                  {c.opciones?.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                </select>
              ) : (
                <input id={`b-${c.clave}`} type={c.tipo === 'numero' ? 'number' : 'text'} step="any"
                  className={`form-control ${err.campos[c.clave] ? 'is-invalid' : ''}`} value={f[c.clave]} onChange={(e) => setF({ ...f, [c.clave]: e.target.value })} />
              )}
            </Campo>
          </div>
        ))}
      </form>
    </Ventana>
  )
}

const CAMPOS_CLIMA: DefCampo[] = [
  { clave: 'nombre', etiqueta: 'Nombre del clima' },
  { clave: 'temp_max_c', etiqueta: 'Temperatura máxima (°C)', tipo: 'numero', ancho: 6 },
  { clave: 'temp_min_c', etiqueta: 'Temperatura mínima (°C)', tipo: 'numero', ancho: 6 },
  { clave: 'humedad_relativa_pct', etiqueta: 'Humedad relativa (%)', tipo: 'numero', ancho: 6 },
  { clave: 'lluvia_mm', etiqueta: 'Lluvia diaria (mm)', tipo: 'numero', ancho: 6 },
  { clave: 'horas_sol', etiqueta: 'Horas de sol', tipo: 'numero', ancho: 6 },
  { clave: 'descripcion', etiqueta: 'Descripción (opcional)', ancho: 6 },
]
const CAMPOS_SISTEMA: DefCampo[] = [
  { clave: 'nombre', etiqueta: 'Nombre', ancho: 6 },
  { clave: 'tipo', etiqueta: 'Tipo', tipo: 'lista', ancho: 6, opciones: Object.entries(NOMBRE_RIEGO) },
  { clave: 'eficiencia_pct', etiqueta: 'Eficiencia (%)', tipo: 'numero', ancho: 4, ayuda: 'Entre 1 y 100' },
  { clave: 'caudal_emisor_lh', etiqueta: 'Caudal por emisor (L/h)', tipo: 'numero', ancho: 4 },
  { clave: 'emisores_m2', etiqueta: 'Emisores por m²', tipo: 'numero', ancho: 4, ayuda: 'Puede ser menor que 1' },
  { clave: 'descripcion', etiqueta: 'Descripción (opcional)' },
]

function texto(r: object, campos: DefCampo[]) {
  const reg = r as Record<string, unknown>
  return Object.fromEntries(campos.map((c) => [c.clave, reg[c.clave] == null ? '' : String(reg[c.clave])]))
}

function VentanaCultivo({ cultivo, alCerrar, alGuardar }: { cultivo: Cultivo | null; alCerrar: () => void; alGuardar: () => void }) {
  const [f, setF] = useState({
    nombre: cultivo?.nombre ?? '', humedad_ideal_pct: String(cultivo?.humedad_ideal_pct ?? 70), descripcion: cultivo?.descripcion ?? '',
    etapas: cultivo?.etapas.map((e) => ({ nombre: e.nombre, kc: String(e.kc), dias: String(e.dias) }))
      ?? [['Inicial', '0.5', '25'], ['Desarrollo', '0.8', '30'], ['Mediados', '1.1', '40'], ['Final', '0.8', '25']].map(([nombre, kc, dias]) => ({ nombre, kc, dias })),
  })
  const err = useErrores()
  const etapa = (i: number, campo: 'nombre' | 'kc' | 'dias', v: string) =>
    setF({ ...f, etapas: f.etapas.map((e, j) => (j === i ? { ...e, [campo]: v } : e)) })
  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    err.limpiar()
    const cuerpo = { nombre: f.nombre, humedad_ideal_pct: Number(f.humedad_ideal_pct), descripcion: f.descripcion || null,
      etapas: f.etapas.map((x) => ({ nombre: x.nombre, kc: Number(x.kc), dias: Number(x.dias) })) }
    try {
      if (cultivo) await api.put(`/api/cultivos/${cultivo.id}`, cuerpo)
      else await api.post('/api/cultivos', cuerpo)
      alGuardar()
    } catch (ex) { err.mostrar(ex) }
  }
  return (
    <Ventana titulo={cultivo ? `Editar ${cultivo.nombre}` : 'Nuevo cultivo'} icono="planta" alCerrar={alCerrar} grande
      pie={<><button className="btn btn-light" onClick={alCerrar}>Cancelar</button><button className="btn btn-primary" form="f-cultivo">Guardar</button></>}>
      <form id="f-cultivo" onSubmit={guardar} noValidate>
        <Aviso>{err.general}</Aviso>
        <div className="row">
          <div className="col-sm-6"><Campo id="c-nombre" etiqueta="Nombre" error={err.campos.nombre}>
            <input id="c-nombre" className="form-control" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} /></Campo></div>
          <div className="col-sm-6"><Campo id="c-hum" etiqueta="Humedad ideal del suelo (%)" error={err.campos.humedad_ideal_pct}>
            <input id="c-hum" type="number" className="form-control" value={f.humedad_ideal_pct} onChange={(e) => setF({ ...f, humedad_ideal_pct: e.target.value })} /></Campo></div>
        </div>
        <h3 className="h6">Etapas y coeficiente de cultivo (Kc)</h3>
        <div className="table-responsive">
          <table className="table">
            <thead><tr><th>Etapa</th><th>Kc</th><th>Días</th><th /></tr></thead>
            <tbody>
              {f.etapas.map((e, i) => (
                <tr key={i}>
                  <td><input aria-label={`Nombre de la etapa ${i + 1}`} className={`form-control form-control-sm ${err.campos[`etapas.${i}.nombre`] ? 'is-invalid' : ''}`} value={e.nombre} onChange={(ev) => etapa(i, 'nombre', ev.target.value)} /></td>
                  <td><input aria-label={`Kc de la etapa ${i + 1}`} type="number" step="0.01" className={`form-control form-control-sm ${err.campos[`etapas.${i}.kc`] ? 'is-invalid' : ''}`} value={e.kc} onChange={(ev) => etapa(i, 'kc', ev.target.value)} /></td>
                  <td><input aria-label={`Días de la etapa ${i + 1}`} type="number" className={`form-control form-control-sm ${err.campos[`etapas.${i}.dias`] ? 'is-invalid' : ''}`} value={e.dias} onChange={(ev) => etapa(i, 'dias', ev.target.value)} /></td>
                  <td><button type="button" className="btn btn-sm btn-outline-light" disabled={f.etapas.length <= 1}
                    onClick={() => setF({ ...f, etapas: f.etapas.filter((_, j) => j !== i) })} aria-label="Quitar etapa">×</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {Object.keys(err.campos).some((k) => k.startsWith('etapas')) && <div className="invalid-feedback d-block">Revise las etapas: Kc entre 0 y 2, días entre 1 y 400.</div>}
        <button type="button" className="btn btn-sm btn-light mt-2" disabled={f.etapas.length >= 8}
          onClick={() => setF({ ...f, etapas: [...f.etapas, { nombre: '', kc: '1', dias: '20' }] })}>+ Etapa</button>
      </form>
    </Ventana>
  )
}

function Origen({ del_sistema }: { del_sistema?: boolean }) {
  return del_sistema ? <span className="small text-crema-suave">Del sistema</span> : <span className="estado estado-CALCULADA">Propio</span>
}

export function Bibliotecas() {
  const { puede } = useSesion()
  const [pestana, setPestana] = useState<Pestana>('cultivos')
  const cultivos = useDatos<Cultivo[]>('/api/cultivos')
  const climas = useDatos<Clima[]>('/api/climas')
  const sistemas = useDatos<SistemaRiego[]>('/api/sistemas-riego')
  const micros = useDatos<Microcontrolador[]>('/api/microcontroladores')
  const [ventana, setVentana] = useState<{ tipo: Pestana; registro: object | null } | null>(null)
  const [error, setError] = useState('')
  const crear = puede('bibliotecas.propias', 'bibliotecas.sistema')

  const listo = () => {
    setVentana(null)
    void ({ cultivos, climas, sistemas, micros }[ventana?.tipo ?? 'cultivos']).recargar()
  }
  const borrar = async (ruta: string, nombre: string, recargar: () => Promise<void>) => {
    if (!confirmar(`¿Eliminar «${nombre}»?`)) return
    try { await api.del(ruta); setError(''); void recargar() } catch (e) { setError(e instanceof Error ? e.message : '') }
  }
  const Acciones = ({ editable, alEditar, alBorrar }: { editable?: boolean; alEditar: () => void; alBorrar: () => void }) =>
    editable ? <td className="text-nowrap"><button className="btn btn-sm btn-light me-1" onClick={alEditar}>Editar</button>
      <button className="btn btn-sm btn-outline-light" onClick={alBorrar}>Eliminar</button></td> : <td />

  const pestanas: [Pestana, string, NombreIcono][] = [['cultivos', 'Cultivos', 'planta'], ['climas', 'Climas', 'sol'], ['sistemas', 'Sistemas de riego', 'gota'], ['micros', 'Microcontroladores', 'engranaje']]

  return (
    <>
      <Letrero icono="cofre" extra={crear && pestana !== 'micros' && (
        <button className="btn btn-primary" onClick={() => setVentana({ tipo: pestana, registro: null })}>+ Nuevo</button>
      )}>Bibliotecas</Letrero>
      <ul className="nav nav-tabs mb-0" role="tablist">
        {pestanas.map(([id, nombre, icono]) => (
          <li className="nav-item" key={id}>
            <button className={`nav-link ${pestana === id ? 'active' : ''}`} role="tab" aria-selected={pestana === id} onClick={() => setPestana(id)}>
              <PixelIcono nombre={icono} tam={16} />{nombre}
            </button>
          </li>
        ))}
      </ul>
      <Panel>
        <Aviso>{error}</Aviso>
        {pestana === 'cultivos' && (cultivos.cargando ? <Cargando /> : (
          <div className="table-responsive"><table className="table table-striped">
            <thead><tr><th>Cultivo</th><th>Humedad ideal</th><th>Kc por etapa</th><th>Origen</th><th /></tr></thead>
            <tbody>{cultivos.datos?.map((c) => (
              <tr key={c.id}>
                <td><strong>{c.nombre}</strong><div className="small text-crema-suave">{c.descripcion}</div></td>
                <td>{num(c.humedad_ideal_pct)} %</td>
                <td className="small">{c.etapas.map((e) => `${e.nombre} ${num(e.kc, 2)}`).join(' · ')}</td>
                <td><Origen del_sistema={c.del_sistema} /></td>
                <Acciones editable={c.editable} alEditar={() => setVentana({ tipo: 'cultivos', registro: c })} alBorrar={() => void borrar(`/api/cultivos/${c.id}`, c.nombre, cultivos.recargar)} />
              </tr>))}</tbody>
          </table></div>
        ))}
        {pestana === 'climas' && (climas.cargando ? <Cargando /> : (
          <>
            <div className="table-responsive"><table className="table table-striped">
              <thead><tr><th>Clima</th><th>Temp. máx / mín</th><th>Humedad</th><th>Lluvia</th><th>Sol</th><th>ETo hoy</th><th>Origen</th><th /></tr></thead>
              <tbody>{climas.datos?.map((c) => (
                <tr key={c.id}>
                  <td><strong>{c.nombre}</strong><div className="small text-crema-suave">{c.descripcion}</div></td>
                  <td>{num(c.temp_max_c, 1)} / {num(c.temp_min_c, 1)} °C</td><td>{num(c.humedad_relativa_pct)} %</td>
                  <td>{num(c.lluvia_mm, 1)} mm</td><td>{num(c.horas_sol, 1)} h</td><td><strong>{num(c.eto_mm, 2)}</strong> mm/día</td>
                  <td><Origen del_sistema={c.del_sistema} /></td>
                  <Acciones editable={c.editable} alEditar={() => setVentana({ tipo: 'climas', registro: c })} alBorrar={() => void borrar(`/api/climas/${c.id}`, c.nombre, climas.recargar)} />
                </tr>))}</tbody>
            </table></div>
            <p className="small text-crema-suave mt-2 mb-0">La ETo (evapotranspiración de referencia) se calcula con la fecha de hoy y los parámetros del sistema (latitud, altitud y viento).</p>
          </>
        ))}
        {pestana === 'sistemas' && (sistemas.cargando ? <Cargando /> : (
          <div className="table-responsive"><table className="table table-striped">
            <thead><tr><th>Sistema</th><th>Tipo</th><th>Eficiencia</th><th>Emisor</th><th>Emisores/m²</th><th>Lámina</th><th>Origen</th><th /></tr></thead>
            <tbody>{sistemas.datos?.map((s) => (
              <tr key={s.id}>
                <td><strong>{s.nombre}</strong><div className="small text-crema-suave">{s.descripcion}</div></td>
                <td>{NOMBRE_RIEGO[s.tipo as TipoRiego]}</td><td>{num(s.eficiencia_pct)} %</td><td>{num(s.caudal_emisor_lh, 1)} L/h</td>
                <td>{num(s.emisores_m2, 4)}</td><td>{num(s.caudal_m2_lh, 2)} L/h·m²</td>
                <td><Origen del_sistema={s.del_sistema} /></td>
                <Acciones editable={s.editable} alEditar={() => setVentana({ tipo: 'sistemas', registro: s })} alBorrar={() => void borrar(`/api/sistemas-riego/${s.id}`, s.nombre, sistemas.recargar)} />
              </tr>))}</tbody>
          </table></div>
        ))}
        {pestana === 'micros' && (micros.cargando ? <Cargando /> : (
          <div className="row g-3">
            {micros.datos?.map((m) => (
              <div className="col-md-4" key={m.id}>
                <div className="dato">
                  <div className="valor"><PixelIcono nombre="engranaje" tam={20} /> {m.nombre}</div>
                  <p className="small mb-2">{m.chip} · {num(m.voltaje_v, 1)} V · {m.pines_analogicos} analógicos · {m.pines_digitales} digitales · lee cada {m.frecuencia_lectura_s} s</p>
                  <p className="small text-crema-suave">{m.descripcion}</p>
                  <table className="table table-sm small">
                    <thead><tr><th>Sensor</th><th>Pin</th></tr></thead>
                    <tbody>{m.sensores.map((s) => <tr key={s.sensor_id}><td>{s.nombre}<div className="text-crema-suave">{s.modelo} · {s.unidad}</div></td><td>{s.pin}</td></tr>)}</tbody>
                  </table>
                </div>
              </div>
            ))}
            <p className="small text-crema-suave mb-0">Las placas y sus sensores se simulan dentro del software: no hace falta hardware.</p>
          </div>
        ))}
      </Panel>

      {ventana?.tipo === 'cultivos' && <VentanaCultivo cultivo={ventana.registro as Cultivo | null} alCerrar={() => setVentana(null)} alGuardar={listo} />}
      {ventana?.tipo === 'climas' && (
        <VentanaFormulario titulo={ventana.registro ? 'Editar clima' : 'Nuevo clima'} icono="sol" campos={CAMPOS_CLIMA}
          inicial={ventana.registro ? texto(ventana.registro, CAMPOS_CLIMA) : { nombre: '', temp_max_c: '30', temp_min_c: '18', humedad_relativa_pct: '65', lluvia_mm: '0', horas_sol: '7', descripcion: '' }}
          ruta={ventana.registro ? `/api/climas/${(ventana.registro as Clima).id}` : '/api/climas'} metodo={ventana.registro ? 'put' : 'post'}
          alCerrar={() => setVentana(null)} alGuardar={listo} />
      )}
      {ventana?.tipo === 'sistemas' && (
        <VentanaFormulario titulo={ventana.registro ? 'Editar sistema de riego' : 'Nuevo sistema de riego'} icono="gota" campos={CAMPOS_SISTEMA}
          inicial={ventana.registro ? texto(ventana.registro, CAMPOS_SISTEMA) : { nombre: '', tipo: 'goteo', eficiencia_pct: '90', caudal_emisor_lh: '2', emisores_m2: '4', descripcion: '' }}
          ruta={ventana.registro ? `/api/sistemas-riego/${(ventana.registro as SistemaRiego).id}` : '/api/sistemas-riego'} metodo={ventana.registro ? 'put' : 'post'}
          alCerrar={() => setVentana(null)} alGuardar={listo} />
      )}
    </>
  )
}
