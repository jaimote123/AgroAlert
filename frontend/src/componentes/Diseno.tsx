/*
  AgroAlert - Marco de todas las pantallas: barra superior con el menú,
  la campana de notificaciones y el usuario. El menú solo muestra lo que el
  rol permite (F23). En el celular el menú se pliega (F19).
*/
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { api } from '../api/cliente'
import { fecha } from '../api/formato'
import { NOMBRE_ALERTA } from '../api/tipos'
import { useAlertas } from '../contexto/Alertas'
import { useSesion } from '../contexto/Sesion'
import { PixelIcono, type NombreIcono } from './PixelIcono'

function Desplegable({ etiqueta, icono, children, alinearDerecha = false }: {
  etiqueta: ReactNode; icono?: NombreIcono; children: ReactNode; alinearDerecha?: boolean
}) {
  const [abierto, setAbierto] = useState(false)
  const caja = useRef<HTMLLIElement>(null)
  const { pathname } = useLocation()
  useEffect(() => setAbierto(false), [pathname])
  useEffect(() => {
    const fuera = (e: MouseEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false) }
    document.addEventListener('mousedown', fuera)
    return () => document.removeEventListener('mousedown', fuera)
  }, [])
  return (
    <li className="nav-item dropdown" ref={caja}>
      <button className="nav-link btn btn-link border-0 shadow-none dropdown-toggle" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>
        {icono && <PixelIcono nombre={icono} tam={18} />}{etiqueta}
      </button>
      <ul className={`dropdown-menu ${abierto ? 'show' : ''} ${alinearDerecha ? 'dropdown-menu-end' : ''}`}>{children}</ul>
    </li>
  )
}

function Opcion({ a, icono, children }: { a: string; icono: NombreIcono; children: ReactNode }) {
  return <li><NavLink className="dropdown-item" to={a}><PixelIcono nombre={icono} tam={16} />{children}</NavLink></li>
}

function Campana() {
  const { resumen, refrescar, pedirPermisoNavegador } = useAlertas()
  const [abierta, setAbierta] = useState(false)
  const caja = useRef<HTMLDivElement>(null)
  const navegar = useNavigate()
  useEffect(() => {
    const fuera = (e: MouseEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierta(false) }
    document.addEventListener('mousedown', fuera)
    return () => document.removeEventListener('mousedown', fuera)
  }, [])
  const abrir = async (id: number, sim: number) => {
    setAbierta(false)
    await api.post(`/api/alertas/${id}/leer`).catch(() => null)
    void refrescar()
    navegar(`/simulaciones/${sim}`)
  }
  const leerTodas = async () => { await api.post('/api/alertas/leer-todas'); void refrescar() }
  return (
    <div className="position-relative" ref={caja}>
      <button className="campana-btn" aria-label={`Notificaciones: ${resumen.no_leidas} sin leer`}
        onClick={() => { setAbierta(!abierta); pedirPermisoNavegador() }}>
        <PixelIcono nombre="campana" tam={26} />
        {resumen.no_leidas > 0 && <span className="campana-contador">{resumen.no_leidas > 99 ? '99+' : resumen.no_leidas}</span>}
      </button>
      {abierta && (
        <div className="dropdown-menu show campana-menu">
          <div className="d-flex justify-content-between align-items-center px-3 py-2">
            <strong className="pixel">Notificaciones</strong>
            {resumen.no_leidas > 0 && <button className="btn btn-sm btn-outline-light" onClick={() => void leerTodas()}>Marcar todas</button>}
          </div>
          {resumen.ultimas.length === 0 && <div className="px-3 pb-3 text-crema-suave">No tiene alertas sin leer.</div>}
          {resumen.ultimas.map((a) => (
            <button key={a.id} className={`campana-item no-leida alerta-${a.tipo} w-100 text-start border-0`} onClick={() => void abrir(a.id, a.simulacion_id)}>
              <strong>{NOMBRE_ALERTA[a.tipo]}</strong> · {a.parcela.nombre} · {a.sector.nombre}
              <div className="small text-crema-suave">{fecha(a.creada_en)}</div>
            </button>
          ))}
          <Link className="campana-item text-center" to="/alertas" onClick={() => setAbierta(false)}>Ver todas las notificaciones</Link>
        </div>
      )}
    </div>
  )
}

export function Diseno() {
  const { usuario, puede, salir } = useSesion()
  const [menuAbierto, setMenuAbierto] = useState(false)
  const { pathname } = useLocation()
  useEffect(() => setMenuAbierto(false), [pathname])
  const admin = puede('usuarios.gestionar', 'roles.gestionar', 'parametros.gestionar', 'bitacora.ver')

  return (
    <>
      <nav className="navbar navbar-expand-lg aa-barra sticky-top">
        <div className="container-xl">
          <Link className="navbar-brand" to="/"><PixelIcono nombre="gota" tam={28} />AgroAlert</Link>
          <div className="d-flex align-items-center gap-1 order-lg-last">
            <Campana />
            <button className="navbar-toggler" aria-label="Abrir el menú" aria-expanded={menuAbierto} onClick={() => setMenuAbierto(!menuAbierto)}>
              <span className="navbar-toggler-icon" />
            </button>
          </div>
          <div className={`collapse navbar-collapse ${menuAbierto ? 'show' : ''}`}>
            <ul className="navbar-nav me-auto">
              <li className="nav-item"><NavLink className="nav-link" to="/" end><PixelIcono nombre="mapa" tam={18} />Inicio</NavLink></li>
              {puede('simulaciones.usar') && <li className="nav-item"><NavLink className="nav-link" to="/simular"><PixelIcono nombre="gota" tam={18} />Ingresar datos</NavLink></li>}
              <li className="nav-item"><NavLink className="nav-link" to="/datos"><PixelIcono nombre="documento" tam={18} />Datos</NavLink></li>
              <li className="nav-item"><NavLink className="nav-link" to="/graficas"><PixelIcono nombre="grafica" tam={18} />Gráficas</NavLink></li>
              {puede('informes.generar') && <li className="nav-item"><NavLink className="nav-link" to="/informe"><PixelIcono nombre="documento" tam={18} />Informe</NavLink></li>}
              <Desplegable etiqueta="Más" icono="cofre">
                {puede('parcelas.gestionar', 'datos.ver_todos') && <Opcion a="/parcelas" icono="planta">Parcelas y sectores</Opcion>}
                <Opcion a="/bibliotecas" icono="cofre">Bibliotecas</Opcion>
                {puede('simulaciones.usar') && <Opcion a="/comparar" icono="balanza">Comparar sistemas</Opcion>}
                <Opcion a="/alertas" icono="campana">Notificaciones</Opcion>
              </Desplegable>
              {admin && (
                <Desplegable etiqueta="Administración" icono="engranaje">
                  {puede('usuarios.gestionar') && <Opcion a="/admin/usuarios" icono="usuario">Usuarios</Opcion>}
                  {puede('roles.gestionar') && <Opcion a="/admin/roles" icono="candado">Roles y permisos</Opcion>}
                  {puede('parametros.gestionar') && <Opcion a="/admin/parametros" icono="engranaje">Parámetros</Opcion>}
                  {puede('bitacora.ver') && <Opcion a="/admin/bitacora" icono="documento">Bitácora</Opcion>}
                </Desplegable>
              )}
            </ul>
            <ul className="navbar-nav">
              <Desplegable etiqueta={usuario?.nombre.split(' ')[0] ?? ''} icono="usuario" alinearDerecha>
                <li><h6 className="dropdown-header">{usuario?.rol.nombre}</h6></li>
                <Opcion a="/cuenta" icono="candado">Mi cuenta</Opcion>
                <li><button className="dropdown-item" onClick={salir}><PixelIcono nombre="tractor" tam={16} />Cerrar sesión</button></li>
              </Desplegable>
            </ul>
          </div>
        </div>
      </nav>
      <main className="container-xl py-4">
        <Outlet />
      </main>
      <footer className="pie">AgroAlert · Simulador de riego con alertas · Introducción a la Ingeniería · UNIAJC</footer>
    </>
  )
}
