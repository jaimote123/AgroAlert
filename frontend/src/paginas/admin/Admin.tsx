/*
  AgroAlert - Administración: usuarios, roles y permisos, parámetros y
  bitácora (F23, F24, F25). Cada pantalla la protege su permiso en el backend.
*/
import { useState, type FormEvent } from 'react'
import { api, consulta } from '../../api/cliente'
import { fecha } from '../../api/formato'
import type { Usuario } from '../../api/tipos'
import { Aviso, Campo, Cargando, Letrero, Paginador, Panel, Ventana, confirmar, useDatos, useErrores } from '../../componentes/comunes'
import { useSesion } from '../../contexto/Sesion'

interface Rol { id: number; nombre: string; descripcion: string | null; por_defecto: boolean; permisos: string[]; usuarios: number }
interface PermisoCat { codigo: string; nombre: string; grupo: string; descripcion: string }

// ---------------------------------------------------------------------------
export function Usuarios() {
  const { usuario: yo, recargar: recargarSesion } = useSesion()
  const [buscar, setBuscar] = useState('')
  const usuarios = useDatos<Usuario[]>(`/api/usuarios${consulta({ buscar })}`)
  const roles = useDatos<Rol[]>('/api/roles')
  const [mensaje, setMensaje] = useState({ tipo: 'ok' as 'ok' | 'error', texto: '' })

  const cambiar = async (u: Usuario, datos: Partial<{ rol_id: number; activo: boolean }>) => {
    try {
      await api.patch(`/api/usuarios/${u.id}`, datos)
      setMensaje({ tipo: 'ok', texto: `Se actualizó a ${u.nombre}.` })
      void usuarios.recargar()
      if (u.id === yo?.id) void recargarSesion()
    } catch (e) { setMensaje({ tipo: 'error', texto: e instanceof Error ? e.message : '' }) }
  }

  return (
    <>
      <Letrero icono="usuario">Usuarios</Letrero>
      <Panel>
        <input className="form-control mb-3" placeholder="Buscar por nombre o correo" value={buscar} onChange={(e) => setBuscar(e.target.value)} aria-label="Buscar usuarios" />
        <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso>
        {usuarios.cargando && !usuarios.datos ? <Cargando /> : (
          <div className="table-responsive"><table className="table table-striped">
            <thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Último ingreso</th><th>Estado</th></tr></thead>
            <tbody>{usuarios.datos?.map((u) => (
              <tr key={u.id}>
                <td>{u.nombre}{u.id === yo?.id && <span className="small text-crema-suave"> (usted)</span>}</td>
                <td>{u.correo}</td>
                <td>
                  <select className="form-select form-select-sm" value={u.rol.id} aria-label={`Rol de ${u.nombre}`}
                    onChange={(e) => void cambiar(u, { rol_id: Number(e.target.value) })}>
                    {roles.datos?.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}
                  </select>
                </td>
                <td className="small">{fecha(u.ultimo_ingreso)}</td>
                <td>
                  <div className="form-check form-switch">
                    <input className="form-check-input" type="checkbox" role="switch" id={`activo-${u.id}`} checked={u.activo}
                      disabled={u.id === yo?.id} onChange={() => void cambiar(u, { activo: !u.activo })} />
                    <label className="form-check-label" htmlFor={`activo-${u.id}`}>{u.activo ? 'Activo' : 'Inactivo'}</label>
                  </div>
                </td>
              </tr>))}</tbody>
          </table></div>
        )}
      </Panel>
    </>
  )
}

// ---------------------------------------------------------------------------
function VentanaRol({ rol, permisos, alCerrar, alGuardar }: { rol: Rol | null; permisos: PermisoCat[]; alCerrar: () => void; alGuardar: () => void }) {
  const [f, setF] = useState({ nombre: rol?.nombre ?? '', descripcion: rol?.descripcion ?? '', por_defecto: rol?.por_defecto ?? false, permisos: rol?.permisos ?? [] })
  const err = useErrores()
  const grupos = [...new Set(permisos.map((p) => p.grupo))]
  const alternar = (c: string) => setF({ ...f, permisos: f.permisos.includes(c) ? f.permisos.filter((x) => x !== c) : [...f.permisos, c] })
  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    err.limpiar()
    try {
      if (rol) await api.put(`/api/roles/${rol.id}`, { ...f, descripcion: f.descripcion || null })
      else await api.post('/api/roles', { ...f, descripcion: f.descripcion || null })
      alGuardar()
    } catch (ex) { err.mostrar(ex) }
  }
  return (
    <Ventana titulo={rol ? `Permisos de ${rol.nombre}` : 'Nuevo rol'} icono="candado" grande alCerrar={alCerrar}
      pie={<><button className="btn btn-light" onClick={alCerrar}>Cancelar</button><button className="btn btn-primary" form="f-rol">Guardar</button></>}>
      <form id="f-rol" onSubmit={guardar} noValidate>
        <Aviso>{err.general}</Aviso>
        <div className="row">
          <div className="col-sm-5"><Campo id="r-nombre" etiqueta="Nombre del rol" error={err.campos.nombre}>
            <input id="r-nombre" className="form-control" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} /></Campo></div>
          <div className="col-sm-7"><Campo id="r-desc" etiqueta="Descripción">
            <input id="r-desc" className="form-control" value={f.descripcion} onChange={(e) => setF({ ...f, descripcion: e.target.value })} /></Campo></div>
        </div>
        <div className="form-check mb-3">
          <input className="form-check-input" type="checkbox" id="r-defecto" checked={f.por_defecto} onChange={() => setF({ ...f, por_defecto: !f.por_defecto })} />
          <label className="form-check-label" htmlFor="r-defecto">Es el rol de quien se registra solo</label>
        </div>
        <div className="row">
          {grupos.map((g) => (
            <fieldset className="col-md-6 mb-3" key={g}>
              <legend className="h6 pixel">{g}</legend>
              {permisos.filter((p) => p.grupo === g).map((p) => (
                <div className="form-check" key={p.codigo}>
                  <input className="form-check-input" type="checkbox" id={`p-${p.codigo}`} checked={f.permisos.includes(p.codigo)} onChange={() => alternar(p.codigo)} />
                  <label className="form-check-label" htmlFor={`p-${p.codigo}`}>{p.nombre}<div className="small text-crema-suave">{p.descripcion}</div></label>
                </div>
              ))}
            </fieldset>
          ))}
        </div>
      </form>
    </Ventana>
  )
}

export function Roles() {
  const { recargar: recargarSesion } = useSesion()
  const roles = useDatos<Rol[]>('/api/roles')
  const permisos = useDatos<PermisoCat[]>('/api/permisos')
  const [editar, setEditar] = useState<Rol | null | 'nuevo'>(null)
  const [error, setError] = useState('')
  const borrar = async (r: Rol) => {
    if (!confirmar(`¿Eliminar el rol ${r.nombre}?`)) return
    try { await api.del(`/api/roles/${r.id}`); setError(''); void roles.recargar() } catch (e) { setError(e instanceof Error ? e.message : '') }
  }
  const nombrePermiso = (c: string) => permisos.datos?.find((p) => p.codigo === c)?.nombre ?? c

  return (
    <>
      <Letrero icono="candado" extra={<button className="btn btn-primary" onClick={() => setEditar('nuevo')}>+ Nuevo rol</button>}>Roles y permisos</Letrero>
      <Aviso>{error}</Aviso>
      {roles.cargando && !roles.datos ? <Cargando /> : (
        <div className="row g-3">
          {roles.datos?.map((r) => (
            <div className="col-md-4" key={r.id}>
              <Panel titulo={r.nombre} icono="candado" className="h-100 mb-0">
                <p className="small">{r.descripcion} · {r.usuarios} usuario(s){r.por_defecto && <> · <strong>rol de registro</strong></>}</p>
                <ul className="small">{r.permisos.map((p) => <li key={p}>{nombrePermiso(p)}</li>)}</ul>
                <div className="d-flex gap-2">
                  <button className="btn btn-sm btn-light" onClick={() => setEditar(r)}>Editar permisos</button>
                  <button className="btn btn-sm btn-outline-light" onClick={() => void borrar(r)} disabled={r.usuarios > 0}>Eliminar</button>
                </div>
              </Panel>
            </div>
          ))}
        </div>
      )}
      {editar && permisos.datos && (
        <VentanaRol rol={editar === 'nuevo' ? null : editar} permisos={permisos.datos} alCerrar={() => setEditar(null)}
          alGuardar={() => { setEditar(null); void roles.recargar(); void recargarSesion() }} />
      )}
    </>
  )
}

// ---------------------------------------------------------------------------
interface Parametro { clave: string; valor: string; tipo: string; nombre: string; descripcion: string; minimo: number | null; maximo: number | null; opciones: string[] | null; actualizado_en: string | null }

function FilaParametro({ p, alGuardar }: { p: Parametro; alGuardar: () => void }) {
  const [valor, setValor] = useState(p.valor)
  const [estado, setEstado] = useState({ tipo: '', texto: '' })
  const guardar = async () => {
    try {
      await api.put(`/api/parametros/${p.clave}`, { valor })
      setEstado({ tipo: 'ok', texto: 'Guardado' })
      alGuardar()
    } catch (e) { setEstado({ tipo: 'error', texto: e instanceof Error ? e.message : '' }) }
  }
  const rango = p.minimo !== null && p.maximo !== null ? `Entre ${p.minimo} y ${p.maximo}.` : ''
  return (
    <tr>
      <td><strong>{p.nombre}</strong><div className="small text-crema-suave">{p.descripcion} {rango}</div></td>
      <td style={{ minWidth: 170 }}>
        {p.tipo === 'booleano' ? (
          <select className="form-select form-select-sm" value={valor} onChange={(e) => setValor(e.target.value)} aria-label={p.nombre}>
            <option value="1">Sí</option><option value="0">No</option>
          </select>
        ) : p.tipo === 'lista' ? (
          <select className="form-select form-select-sm" value={valor} onChange={(e) => setValor(e.target.value)} aria-label={p.nombre}>
            {p.opciones?.map((o) => <option key={o} value={o}>{o === 'penman' ? 'FAO Penman-Monteith' : o === 'hargreaves' ? 'Hargreaves' : o}</option>)}
          </select>
        ) : (
          <input className={`form-control form-control-sm ${estado.tipo === 'error' ? 'is-invalid' : ''}`} value={valor} onChange={(e) => setValor(e.target.value)} aria-label={p.nombre} />
        )}
        {estado.texto && <div className={`small mt-1 ${estado.tipo === 'error' ? 'invalid-feedback d-block' : 'text-success'}`}>{estado.texto}</div>}
      </td>
      <td><button className="btn btn-sm btn-primary" disabled={valor === p.valor} onClick={() => void guardar()}>Guardar</button></td>
      <td className="small text-crema-suave">{fecha(p.actualizado_en)}</td>
    </tr>
  )
}

export function Parametros() {
  const { recargar } = useSesion()
  const params = useDatos<Parametro[]>('/api/parametros')
  return (
    <>
      <Letrero icono="engranaje">Parámetros del sistema</Letrero>
      <Aviso tipo="info">Estos valores los usan el cálculo, la simulación y las alertas. Los cambios aplican a las simulaciones que se calculen desde ahora; las ya calculadas conservan sus valores.</Aviso>
      <Panel>
        {params.cargando && !params.datos ? <Cargando /> : (
          <div className="table-responsive"><table className="table table-striped">
            <thead><tr><th>Parámetro</th><th>Valor</th><th /><th>Último cambio</th></tr></thead>
            <tbody>{params.datos?.map((p) => <FilaParametro key={`${p.clave}-${p.valor}`} p={p} alGuardar={() => { void params.recargar(); void recargar() }} />)}</tbody>
          </table></div>
        )}
      </Panel>
    </>
  )
}

// ---------------------------------------------------------------------------
interface FilaBitacora { id: number; fecha: string; accion: string; entidad: string | null; entidad_id: number | null; detalle: string | null; ip: string | null; usuario: { id: number; nombre: string } | null }

export function Bitacora() {
  const [f, setF] = useState({ accion: '', usuario_id: '', desde: '', hasta: '' })
  const [pagina, setPagina] = useState(1)
  const usuarios = useDatos<Usuario[]>('/api/usuarios')
  const datos = useDatos<{ total: number; por_pagina: number; acciones: string[]; filas: FilaBitacora[] }>(`/api/bitacora${consulta({ ...f, pagina })}`)
  const filtrar = (c: keyof typeof f, v: string) => { setF({ ...f, [c]: v }); setPagina(1) }
  return (
    <>
      <Letrero icono="documento">Bitácora</Letrero>
      <Panel>
        <div className="row g-2 mb-3">
          <div className="col-6 col-md-3">
            <select className="form-select" value={f.accion} onChange={(e) => filtrar('accion', e.target.value)} aria-label="Acción">
              <option value="">Todas las acciones</option>{datos.datos?.acciones.map((a) => <option key={a}>{a}</option>)}
            </select>
          </div>
          <div className="col-6 col-md-3">
            <select className="form-select" value={f.usuario_id} onChange={(e) => filtrar('usuario_id', e.target.value)} aria-label="Usuario">
              <option value="">Todos los usuarios</option>{usuarios.datos?.map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}
            </select>
          </div>
          <div className="col-6 col-md-3"><input type="date" className="form-control" value={f.desde} onChange={(e) => filtrar('desde', e.target.value)} aria-label="Desde" /></div>
          <div className="col-6 col-md-3"><input type="date" className="form-control" value={f.hasta} onChange={(e) => filtrar('hasta', e.target.value)} aria-label="Hasta" /></div>
        </div>
        <Aviso>{datos.error}</Aviso>
        {datos.cargando && !datos.datos ? <Cargando /> : datos.datos && (
          <>
            <div className="table-responsive"><table className="table table-striped small">
              <thead><tr><th>Fecha</th><th>Usuario</th><th>Acción</th><th>Registro</th><th>Detalle</th><th>IP</th></tr></thead>
              <tbody>{datos.datos.filas.map((b) => (
                <tr key={b.id}>
                  <td className="text-nowrap">{fecha(b.fecha)}</td><td>{b.usuario?.nombre ?? '—'}</td>
                  <td><span className={`estado ${b.accion.includes('FALLIDO') ? 'estado-AGUA_AGOTADA' : b.accion === 'ELIMINAR' ? 'estado-PAUSADA' : 'estado-CALCULADA'}`}>{b.accion}</span></td>
                  <td>{b.entidad}{b.entidad_id ? ` #${b.entidad_id}` : ''}</td><td>{b.detalle}</td><td>{b.ip}</td>
                </tr>))}</tbody>
            </table></div>
            <Paginador total={datos.datos.total} pagina={pagina} porPagina={datos.datos.por_pagina} alCambiar={setPagina} />
          </>
        )}
      </Panel>
    </>
  )
}
