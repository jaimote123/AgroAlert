/*
  AgroAlert - Alertas en pantalla, notificación del navegador y campana (F12, F13)
  ---------------------------------------------------------------------------
  * anunciar(alertas): muestra la ventana "¡El riego ha terminado!" (wireframe 5),
    suena un pitido de 8 bits y manda la notificación del navegador.
  * La campana pregunta cada 30 s cuántas alertas sin leer hay.
*/
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/cliente'
import type { Alerta } from '../api/tipos'
import { NOMBRE_ALERTA } from '../api/tipos'
import { PixelIcono } from '../componentes/PixelIcono'
import { useSesion } from './Sesion'

interface Resumen { no_leidas: number; ultimas: Alerta[] }
interface ContextoAlertas {
  resumen: Resumen
  refrescar: () => Promise<void>
  anunciar: (alertas: Alerta[]) => void
  pedirPermisoNavegador: () => void
}

const Contexto = createContext<ContextoAlertas | null>(null)

/** Dos notas cuadradas, como un juego de 8 bits (sin archivos de audio) */
function pitido(tipo: Alerta['tipo']) {
  try {
    const ctx = new AudioContext()
    const notas = tipo === 'RIEGO_TERMINADO' ? [660, 880, 1320] : tipo === 'AGUA_AGOTADA' ? [440, 330, 220] : [600, 600]
    notas.forEach((f, i) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = 'square'
      o.frequency.value = f
      g.gain.value = 0.06
      o.connect(g).connect(ctx.destination)
      o.start(ctx.currentTime + i * 0.13)
      o.stop(ctx.currentTime + i * 0.13 + 0.11)
    })
    setTimeout(() => void ctx.close(), 1000)
  } catch { /* el navegador no deja sonar sin un clic previo: no pasa nada */ }
}

function notificarNavegador(a: Alerta) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return
  try {
    new Notification(`AgroAlert · ${NOMBRE_ALERTA[a.tipo]}`, { body: a.mensaje, icon: '/favicon.svg', tag: `alerta-${a.id}` })
  } catch { /* algunos celulares solo permiten notificaciones desde un service worker */ }
}

export function ProveedorAlertas({ children }: { children: ReactNode }) {
  const { usuario } = useSesion()
  const navegar = useNavigate()
  const [resumen, setResumen] = useState<Resumen>({ no_leidas: 0, ultimas: [] })
  const [cola, setCola] = useState<Alerta[]>([])
  const intervalo = useRef<number | undefined>(undefined)

  const refrescar = useCallback(async () => {
    try { setResumen(await api.get<Resumen>('/api/alertas/resumen')) } catch { /* sin conexión: se intenta luego */ }
  }, [])

  useEffect(() => {
    window.clearInterval(intervalo.current)
    if (!usuario) return
    void refrescar()
    intervalo.current = window.setInterval(() => void refrescar(), 30000)
    return () => window.clearInterval(intervalo.current)
  }, [usuario, refrescar])

  const anunciar = useCallback((alertas: Alerta[]) => {
    if (!alertas.length) return
    alertas.forEach((a) => { pitido(a.tipo); notificarNavegador(a) })
    setCola((c) => [...c, ...alertas])
    void refrescar()
  }, [refrescar])

  const pedirPermisoNavegador = () => {
    if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission()
  }

  const actual = cola[0]
  const cerrar = async (irAlInforme: boolean) => {
    if (!actual) return
    setCola((c) => c.slice(1))
    try { await api.post(`/api/alertas/${actual.id}/leer`) } catch { /* se marca después */ }
    void refrescar()
    if (irAlInforme) navegar(`/informe?sim=${actual.simulacion_id}`)
  }

  return (
    <Contexto.Provider value={{ resumen, refrescar, anunciar, pedirPermisoNavegador }}>
      {children}
      {actual && (
        <div className="fondo-modal">
          <div className={`ventana ventana-alerta tipo-${actual.tipo}`} role="alertdialog" aria-modal="true" aria-labelledby="alerta-titulo">
            <div className="ventana-cabeza"><h2 id="alerta-titulo"><PixelIcono nombre="alerta" tam={22} />{NOMBRE_ALERTA[actual.tipo]}</h2></div>
            <div className="ventana-cuerpo">
              <PixelIcono nombre={actual.tipo === 'TANQUE_BAJO' ? 'tanque' : actual.tipo === 'AGUA_AGOTADA' ? 'alerta' : 'gota'} tam={56} className="salto" />
              <div className="mensaje-grande">
                {actual.tipo === 'RIEGO_TERMINADO' ? '¡El riego ha terminado!' : actual.tipo === 'AGUA_AGOTADA' ? '¡Se acabó el agua!' : 'El tanque está bajo'}
              </div>
              <p className="mb-0">{actual.mensaje}</p>
            </div>
            <div className="ventana-pie justify-content-center">
              {actual.tipo !== 'TANQUE_BAJO' && (
                <button className="btn btn-primary btn-lg" onClick={() => void cerrar(true)} autoFocus>
                  <PixelIcono nombre="documento" tam={18} />Abrir informe
                </button>
              )}
              <button className="btn btn-light btn-lg" onClick={() => void cerrar(false)} autoFocus={actual.tipo === 'TANQUE_BAJO'}>Cerrar</button>
            </div>
          </div>
        </div>
      )}
    </Contexto.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAlertas() {
  const c = useContext(Contexto)
  if (!c) throw new Error('useAlertas va dentro de <ProveedorAlertas>')
  return c
}
