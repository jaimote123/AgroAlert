/*
  AgroAlert - Vista de datos (F14, wireframe 3)
  Tabla de las simulaciones con filtros, búsqueda, orden por columna,
  páginas y botón "Quitar filtros". Los datos los pagina el backend.
*/
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { consulta } from '../api/cliente'
import { duracion, fecha, num } from '../api/formato'
import type { Cultivo, Estado, Pagina, Parcela, Simulacion, SistemaRiego } from '../api/tipos'
import { NOMBRE_ESTADO } from '../api/tipos'
import { Aviso, Cargando, EstadoSim, Letrero, Paginador, Panel, Vacio, useDatos } from '../componentes/comunes'
import { PixelIcono } from '../componentes/PixelIcono'
import { useSesion } from '../contexto/Sesion'

const FILTROS_VACIOS = { buscar: '', parcela_id: '', cultivo_id: '', sistema_id: '', estado: '', desde: '', hasta: '' }

export function Datos() {
  const { puede } = useSesion()
  const [filtros, setFiltros] = useState(FILTROS_VACIOS)
  const [buscarEscrito, setBuscarEscrito] = useState('')
  const [orden, setOrden] = useState({ campo: 'fecha', direccion: 'desc' as 'asc' | 'desc' })
  const [pagina, setPagina] = useState(1)
  const parcelas = useDatos<Parcela[]>('/api/parcelas')
  const cultivos = useDatos<Cultivo[]>('/api/cultivos')
  const sistemas = useDatos<SistemaRiego[]>('/api/sistemas-riego')

  // la búsqueda espera a que termine de escribir
  useEffect(() => {
    const t = setTimeout(() => { setFiltros((f) => ({ ...f, buscar: buscarEscrito })); setPagina(1) }, 400)
    return () => clearTimeout(t)
  }, [buscarEscrito])

  const ruta = `/api/simulaciones${consulta({ ...filtros, orden: orden.campo, direccion: orden.direccion, pagina, por_pagina: 10 })}`
  const { datos, error, cargando } = useDatos<Pagina<Simulacion>>(ruta)
  const verTodos = puede('datos.ver_todos')

  const filtrar = (campo: keyof typeof FILTROS_VACIOS, valor: string) => { setFiltros({ ...filtros, [campo]: valor }); setPagina(1) }
  const ordenar = (campo: string) => setOrden((o) => ({ campo, direccion: o.campo === campo && o.direccion === 'desc' ? 'asc' : 'desc' }))
  const hayFiltros = Object.values(filtros).some(Boolean) || buscarEscrito
  const Col = ({ campo, children }: { campo: string; children: string }) => (
    <th className="ordenable" onClick={() => ordenar(campo)} aria-sort={orden.campo === campo ? (orden.direccion === 'asc' ? 'ascending' : 'descending') : 'none'}>
      {children} {orden.campo === campo ? (orden.direccion === 'asc' ? '▲' : '▼') : ''}
    </th>
  )

  return (
    <>
      <Letrero icono="documento" extra={<Link className="btn btn-light" to="/informe"><PixelIcono nombre="documento" tam={16} />Ir al informe</Link>}>
        Vista de datos
      </Letrero>
      <Panel>
        <div className="row g-2 align-items-end mb-3">
          <div className="col-md-4">
            <label className="form-label small" htmlFor="buscar">Buscar</label>
            <input id="buscar" className="form-control" placeholder="Parcela, sector, cultivo, sistema..." value={buscarEscrito} onChange={(e) => setBuscarEscrito(e.target.value)} />
          </div>
          <div className="col-6 col-md-2">
            <label className="form-label small" htmlFor="f-parcela">Parcela</label>
            <select id="f-parcela" className="form-select" value={filtros.parcela_id} onChange={(e) => filtrar('parcela_id', e.target.value)}>
              <option value="">Todas</option>
              {parcelas.datos?.map((p) => <option key={p.id} value={p.id}>{p.nombre}{verTodos && !p.editable ? ` (${p.dueno.nombre})` : ''}</option>)}
            </select>
          </div>
          <div className="col-6 col-md-2">
            <label className="form-label small" htmlFor="f-cultivo">Cultivo</label>
            <select id="f-cultivo" className="form-select" value={filtros.cultivo_id} onChange={(e) => filtrar('cultivo_id', e.target.value)}>
              <option value="">Todos</option>
              {cultivos.datos?.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </div>
          <div className="col-6 col-md-2">
            <label className="form-label small" htmlFor="f-sistema">Sistema</label>
            <select id="f-sistema" className="form-select" value={filtros.sistema_id} onChange={(e) => filtrar('sistema_id', e.target.value)}>
              <option value="">Todos</option>
              {sistemas.datos?.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
            </select>
          </div>
          <div className="col-6 col-md-2">
            <label className="form-label small" htmlFor="f-estado">Estado</label>
            <select id="f-estado" className="form-select" value={filtros.estado} onChange={(e) => filtrar('estado', e.target.value)}>
              <option value="">Todos</option>
              {(Object.keys(NOMBRE_ESTADO) as Estado[]).map((e) => <option key={e} value={e}>{NOMBRE_ESTADO[e]}</option>)}
            </select>
          </div>
          <div className="col-6 col-md-2">
            <label className="form-label small" htmlFor="f-desde">Desde</label>
            <input id="f-desde" type="date" className="form-control" value={filtros.desde} onChange={(e) => filtrar('desde', e.target.value)} />
          </div>
          <div className="col-6 col-md-2">
            <label className="form-label small" htmlFor="f-hasta">Hasta</label>
            <input id="f-hasta" type="date" className="form-control" value={filtros.hasta} onChange={(e) => filtrar('hasta', e.target.value)} />
          </div>
          <div className="col-md-2">
            <button className="btn btn-outline-light w-100" disabled={!hayFiltros}
              onClick={() => { setFiltros(FILTROS_VACIOS); setBuscarEscrito(''); setPagina(1) }}>Quitar filtros</button>
          </div>
        </div>

        <Aviso>{error}</Aviso>
        {cargando && !datos ? <Cargando /> : datos && datos.total === 0 ? (
          <Vacio icono="documento">{hayFiltros ? 'Ninguna simulación cumple esos filtros.' : <>Todavía no hay simulaciones. <Link to="/simular">Haga la primera</Link>.</>}</Vacio>
        ) : datos && (
          <>
            <div className="table-responsive">
              <table className="table table-striped table-hover align-middle">
                <thead>
                  <tr>
                    <th>N.º</th>
                    <Col campo="fecha">Fecha</Col>
                    <Col campo="parcela">Parcela</Col>
                    <Col campo="sector">Sector</Col>
                    <Col campo="cultivo">Cultivo</Col>
                    <Col campo="sistema">Sistema</Col>
                    <Col campo="litros">Consumo</Col>
                    <Col campo="duracion">Duración</Col>
                    <Col campo="estado">Estado</Col>
                    {verTodos && <Col campo="usuario">Usuario</Col>}
                    <th><span className="visually-hidden">Acciones</span></th>
                  </tr>
                </thead>
                <tbody>
                  {datos.filas.map((s) => (
                    <tr key={s.id}>
                      <td>{s.id}</td>
                      <td>{fecha(s.hora_inicio)}</td>
                      <td>{s.parcela.nombre}</td>
                      <td>{s.sector.nombre}</td>
                      <td>{s.cultivo.nombre}</td>
                      <td>{s.sistema.nombre}</td>
                      <td>{s.litros_necesarios == null ? '—' : `${num(s.litros_necesarios, 1)} L`}</td>
                      <td>{duracion(s.duracion_min)}</td>
                      <td><EstadoSim estado={s.estado} /></td>
                      {verTodos && <td>{s.usuario.nombre}</td>}
                      <td className="text-nowrap">
                        <Link className="btn btn-sm btn-info me-1" to={`/simulaciones/${s.id}`}>Abrir</Link>
                        <Link className="btn btn-sm btn-outline-light" to={`/graficas?sim=${s.id}`} aria-label={`Gráficas de la simulación ${s.id}`}><PixelIcono nombre="grafica" tam={14} /></Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Paginador total={datos.total} pagina={pagina} porPagina={datos.por_pagina} alCambiar={setPagina} />
          </>
        )}
      </Panel>
    </>
  )
}
