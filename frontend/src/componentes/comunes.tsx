/*
  AgroAlert - Piezas que se repiten en todas las pantallas
  (los "componentes reutilizables" del prototipo en Figma)
*/
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { api, ErrorApi } from '../api/cliente'
import type { Estado } from '../api/tipos'
import { NOMBRE_ESTADO } from '../api/tipos'
import { PixelIcono, type NombreIcono } from './PixelIcono'

/** Carga datos de la API y los vuelve a pedir con recargar() */
export function useDatos<T>(ruta: string | null) {
  const [datos, setDatos] = useState<T | null>(null)
  const [error, setError] = useState('')
  const [cargando, setCargando] = useState(!!ruta)

  const recargar = useCallback(async () => {
    if (!ruta) return
    setCargando(true)
    try {
      setDatos(await api.get<T>(ruta))
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cargar.')
    } finally {
      setCargando(false)
    }
  }, [ruta])

  useEffect(() => { void recargar() }, [recargar])
  return { datos, error, cargando, recargar, setDatos }
}

/** Para los formularios: guarda el mensaje general y el error de cada campo */
export function useErrores() {
  const [general, setGeneral] = useState('')
  const [campos, setCampos] = useState<Record<string, string>>({})
  const limpiar = () => { setGeneral(''); setCampos({}) }
  const mostrar = (e: unknown) => {
    if (e instanceof ErrorApi) { setGeneral(e.message); setCampos(e.campos) }
    else setGeneral('Algo salió mal. Intente de nuevo.')
  }
  return { general, campos, limpiar, mostrar }
}

export function Letrero({ icono, children, extra }: { icono: NombreIcono; children: ReactNode; extra?: ReactNode }) {
  return (
    <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
      <div className="letrero"><PixelIcono nombre={icono} tam={26} /><h1>{children}</h1></div>
      {extra && <div className="d-flex gap-2 flex-wrap mb-3">{extra}</div>}
    </div>
  )
}

export function Panel({ titulo, icono, children, className = '', extra }: {
  titulo?: ReactNode; icono?: NombreIcono; children: ReactNode; className?: string; extra?: ReactNode
}) {
  return (
    <section className={`panel ${className}`}>
      {(titulo || extra) && (
        <div className="d-flex justify-content-between align-items-start gap-2 flex-wrap">
          {titulo && <h2 className="panel-titulo">{icono && <PixelIcono nombre={icono} tam={20} />}{titulo}</h2>}
          {extra}
        </div>
      )}
      {children}
    </section>
  )
}

export function Cargando({ texto = 'Cargando...' }: { texto?: string }) {
  return <div className="cargando" role="status"><PixelIcono nombre="gota" tam={22} />{texto}</div>
}

export function Vacio({ icono = 'planta', children }: { icono?: NombreIcono; children: ReactNode }) {
  return <div className="vacio"><PixelIcono nombre={icono} tam={48} /><div>{children}</div></div>
}

export function Aviso({ tipo = 'error', children }: { tipo?: 'error' | 'ok' | 'info' | 'naranja'; children: ReactNode }) {
  if (!children) return null
  const icono: NombreIcono = tipo === 'ok' ? 'check' : tipo === 'info' ? 'gota' : 'alerta'
  return <div className={`aviso aviso-${tipo}`} role={tipo === 'error' ? 'alert' : 'status'}><PixelIcono nombre={icono} tam={18} /><div>{children}</div></div>
}

export function EstadoSim({ estado }: { estado: Estado }) {
  return <span className={`estado estado-${estado}`}>{NOMBRE_ESTADO[estado]}</span>
}

export function Dato({ etiqueta, valor, unidad, icono }: { etiqueta: string; valor: ReactNode; unidad?: string; icono?: NombreIcono }) {
  return (
    <div className="dato">
      <div className="etiqueta">{icono && <PixelIcono nombre={icono} tam={14} />}{etiqueta}</div>
      <div className="valor">{valor}{unidad && <span className="unidad">{unidad}</span>}</div>
    </div>
  )
}

/** Ventana emergente hecha en React (no necesita el JavaScript de Bootstrap) */
export function Ventana({ titulo, icono, children, pie, alCerrar, grande = false }: {
  titulo: ReactNode; icono?: NombreIcono; children: ReactNode; pie?: ReactNode; alCerrar: () => void; grande?: boolean
}) {
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') alCerrar() }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [alCerrar])
  return (
    <div className="fondo-modal" onMouseDown={(e) => { if (e.target === e.currentTarget) alCerrar() }}>
      <div className={`ventana ${grande ? 'ventana-grande' : ''}`} role="dialog" aria-modal="true">
        <div className="ventana-cabeza">
          <h2>{icono && <PixelIcono nombre={icono} tam={22} />}{titulo}</h2>
          <button type="button" className="btn-cerrar-x" onClick={alCerrar} aria-label="Cerrar">×</button>
        </div>
        <div className="ventana-cuerpo">{children}</div>
        {pie && <div className="ventana-pie">{pie}</div>}
      </div>
    </div>
  )
}

/** Campo de contraseña con un botón de ojo para mostrar u ocultar lo escrito */
export function CampoClave({ id, valor, alCambiar, invalido, autoComplete, autoFocus }: {
  id: string; valor: string; alCambiar: (v: string) => void; invalido?: boolean
  autoComplete?: string; autoFocus?: boolean
}) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="campo-clave">
      <input id={id} type={visible ? 'text' : 'password'} className={`form-control ${invalido ? 'is-invalid' : ''}`}
        value={valor} onChange={(e) => alCambiar(e.target.value)} autoComplete={autoComplete} autoFocus={autoFocus} required />
      <button type="button" className="campo-clave-ojo" onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={visible}
        title={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
        <PixelIcono nombre={visible ? 'ojoCerrado' : 'ojo'} tam={20} />
      </button>
    </div>
  )
}

/** Campo de formulario con su etiqueta y su error */
export function Campo({ id, etiqueta, error, ayuda, icono, children }: {
  id: string; etiqueta: string; error?: string; ayuda?: ReactNode; icono?: NombreIcono; children: ReactNode
}) {
  return (
    <div className="mb-3">
      <label className="form-label" htmlFor={id}>{etiqueta}</label>
      <div className={icono ? 'campo-icono' : undefined}>
        {icono && <PixelIcono nombre={icono} tam={18} />}
        {children}
      </div>
      {error && <div className="invalid-feedback d-block">{error}</div>}
      {ayuda && !error && <div className="form-text">{ayuda}</div>}
    </div>
  )
}

export function Paginador({ total, pagina, porPagina, alCambiar }: {
  total: number; pagina: number; porPagina: number; alCambiar: (p: number) => void
}) {
  const paginas = Math.max(1, Math.ceil(total / porPagina))
  const desde = total === 0 ? 0 : (pagina - 1) * porPagina + 1
  return (
    <div className="paginador">
      <span>{desde}–{Math.min(pagina * porPagina, total)} de {total}</span>
      <div className="d-flex gap-2 align-items-center">
        <button className="btn btn-sm btn-outline-light" disabled={pagina <= 1} onClick={() => alCambiar(pagina - 1)}>‹ Anterior</button>
        <span>Página {pagina} de {paginas}</span>
        <button className="btn btn-sm btn-outline-light" disabled={pagina >= paginas} onClick={() => alCambiar(pagina + 1)}>Siguiente ›</button>
      </div>
    </div>
  )
}

/** Pregunta antes de borrar algo */
export function confirmar(mensaje: string) {
  return window.confirm(mensaje)
}
