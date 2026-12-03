/*
  AgroAlert - VISTA (la V de MVC): punto de entrada del frontend
  ---------------------------------------------------------------------------
  Rutas de las pantallas. Las que piden un permiso usan <Permiso>; aun así,
  el backend vuelve a revisar todo (el frontend solo oculta lo que no toca).
*/
import '@fontsource/pixelify-sans/400.css'
import '@fontsource/pixelify-sans/600.css'
import '@fontsource/roboto/400.css'
import '@fontsource/roboto/500.css'
import '@fontsource/roboto/700.css'
import 'bootstrap/dist/css/bootstrap.min.css'
import './estilos/tema.css'

import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import type { Permiso } from './api/tipos'
import { Cargando, Letrero, Panel, Vacio } from './componentes/comunes'
import { Diseno } from './componentes/Diseno'
import { ProveedorAlertas } from './contexto/Alertas'
import { ProveedorSesion, useSesion } from './contexto/Sesion'
import { Ingresar, OlvideClave, Registro, Restablecer } from './paginas/Acceso'
import { Bitacora, Parametros, Roles, Usuarios } from './paginas/admin/Admin'
import { Alertas } from './paginas/Alertas'
import { Bibliotecas } from './paginas/Bibliotecas'
import { Comparar } from './paginas/Comparar'
import { Datos } from './paginas/Datos'
import { Graficas } from './paginas/Graficas'
import { Informe } from './paginas/Informe'
import { Inicio } from './paginas/Inicio'
import { MiCuenta } from './paginas/MiCuenta'
import { NuevaSimulacion } from './paginas/NuevaSimulacion'
import { Parcelas } from './paginas/Parcelas'
import { Simulacion } from './paginas/Simulacion'

/** Sin sesión, manda a ingresar */
function ConSesion({ children }: { children: ReactNode }) {
  const { usuario, cargando } = useSesion()
  const { pathname } = useLocation()
  if (cargando) return <Cargando texto="Preparando el terreno..." />
  if (!usuario) return <Navigate to="/ingresar" replace state={{ desde: pathname }} />
  return <>{children}</>
}

/** Con sesión, las pantallas de ingreso mandan al inicio */
function SinSesion({ children }: { children: ReactNode }) {
  const { usuario, cargando } = useSesion()
  if (cargando) return <Cargando />
  return usuario ? <Navigate to="/" replace /> : <>{children}</>
}

function Permiso({ p, children }: { p: Permiso[]; children: ReactNode }) {
  const { puede } = useSesion()
  if (puede(...p)) return <>{children}</>
  return <><Letrero icono="candado">Sin permiso</Letrero><Panel><Vacio icono="candado">Su rol no tiene acceso a esta pantalla.</Vacio></Panel></>
}

function App() {
  return (
    <Routes>
      <Route path="/ingresar" element={<SinSesion><Ingresar /></SinSesion>} />
      <Route path="/registro" element={<SinSesion><Registro /></SinSesion>} />
      <Route path="/olvide-clave" element={<SinSesion><OlvideClave /></SinSesion>} />
      <Route path="/restablecer" element={<Restablecer />} />
      <Route element={<ConSesion><ProveedorAlertas><Diseno /></ProveedorAlertas></ConSesion>}>
        <Route index element={<Inicio />} />
        <Route path="simular" element={<Permiso p={['simulaciones.usar']}><NuevaSimulacion /></Permiso>} />
        <Route path="simulaciones/:id" element={<Simulacion />} />
        <Route path="datos" element={<Datos />} />
        <Route path="graficas" element={<Graficas />} />
        <Route path="informe" element={<Permiso p={['informes.generar']}><Informe /></Permiso>} />
        <Route path="parcelas" element={<Parcelas />} />
        <Route path="bibliotecas" element={<Bibliotecas />} />
        <Route path="comparar" element={<Permiso p={['simulaciones.usar']}><Comparar /></Permiso>} />
        <Route path="alertas" element={<Alertas />} />
        <Route path="cuenta" element={<MiCuenta />} />
        <Route path="admin/usuarios" element={<Permiso p={['usuarios.gestionar']}><Usuarios /></Permiso>} />
        <Route path="admin/roles" element={<Permiso p={['roles.gestionar']}><Roles /></Permiso>} />
        <Route path="admin/parametros" element={<Permiso p={['parametros.gestionar']}><Parametros /></Permiso>} />
        <Route path="admin/bitacora" element={<Permiso p={['bitacora.ver']}><Bitacora /></Permiso>} />
        <Route path="*" element={<Panel><Vacio icono="mapa">Esta página no existe.</Vacio></Panel>} />
      </Route>
    </Routes>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ProveedorSesion>
        <App />
      </ProveedorSesion>
    </BrowserRouter>
  </StrictMode>,
)
