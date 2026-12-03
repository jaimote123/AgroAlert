/*
  AgroAlert - Contexto de sesión
  ---------------------------------------------------------------------------
  Guarda quién entró, su rol y sus permisos, y los comparte con todas las
  pantallas. puede('bitacora.ver') dice si se muestra un menú o un botón (la
  revisión de verdad la hace siempre el backend).
*/
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, avisarSesionVencida, token } from '../api/cliente'
import type { Permiso, Usuario } from '../api/tipos'

interface Sesion {
  usuario: Usuario | null
  cargando: boolean
  velocidades: number[]
  umbralTanque: number
  puede: (...permisos: Permiso[]) => boolean
  entrar: (tokenNuevo: string, usuario: Usuario) => void
  salir: () => void
  recargar: () => Promise<void>
}

const Contexto = createContext<Sesion | null>(null)

interface RespuestaYo { usuario: Usuario; velocidades: number[]; umbral_tanque_bajo_pct: number }

export function ProveedorSesion({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null)
  const [cargando, setCargando] = useState(true)
  const [velocidades, setVelocidades] = useState([1, 10, 60])
  const [umbralTanque, setUmbral] = useState(20)

  const salir = useCallback(() => {
    token.borrar()
    setUsuario(null)
  }, [])

  const recargar = useCallback(async () => {
    if (!token.leer()) { setCargando(false); return }
    try {
      const yo = await api.get<RespuestaYo>('/api/auth/yo')
      setUsuario(yo.usuario)
      setVelocidades(yo.velocidades)
      setUmbral(yo.umbral_tanque_bajo_pct)
    } catch {
      salir()
    } finally {
      setCargando(false)
    }
  }, [salir])

  useEffect(() => {
    avisarSesionVencida(salir)
    void recargar()
  }, [recargar, salir])

  const entrar = (t: string, u: Usuario) => {
    token.guardar(t)
    setUsuario(u)
    void recargar()
  }

  const puede = (...permisos: Permiso[]) => !!usuario?.permisos?.some((p) => permisos.includes(p))

  return (
    <Contexto.Provider value={{ usuario, cargando, velocidades, umbralTanque, puede, entrar, salir, recargar }}>
      {children}
    </Contexto.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useSesion() {
  const s = useContext(Contexto)
  if (!s) throw new Error('useSesion va dentro de <ProveedorSesion>')
  return s
}
