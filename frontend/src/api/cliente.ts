/*
  AgroAlert - Cliente de la API
  ---------------------------------------------------------------------------
  Todas las pantallas hablan con el backend por aquí (ninguna vista toca la
  base de datos). Manda el token de la sesión y convierte los errores del
  backend ({detail, campos}) en un ErrorApi que los formularios saben mostrar.
*/

// Dirección del backend. En el hosting se cambia en public/config.js (queda
// junto al index.html) sin volver a compilar; en desarrollo va vacía y Vite
// manda /api al backend local (vite.config.ts).
declare global {
  interface Window { AGROALERT_CONFIG?: { apiUrl?: string } }
}
const BASE = (window.AGROALERT_CONFIG?.apiUrl || import.meta.env.VITE_API_URL || '').replace(/\/+$/, '')
const CLAVE_TOKEN = 'agroalert.token'

export class ErrorApi extends Error {
  estado: number
  campos: Record<string, string>
  constructor(estado: number, mensaje: string, campos: Record<string, string> = {}) {
    super(mensaje)
    this.estado = estado
    this.campos = campos
  }
}

export const token = {
  leer: () => localStorage.getItem(CLAVE_TOKEN),
  guardar: (t: string) => localStorage.setItem(CLAVE_TOKEN, t),
  borrar: () => localStorage.removeItem(CLAVE_TOKEN),
}

// Si la sesión vence en medio del uso, el contexto de sesión se entera por aquí
let alVencerSesion: () => void = () => {}
export const avisarSesionVencida = (fn: () => void) => { alVencerSesion = fn }

async function pedir(metodo: string, ruta: string, cuerpo?: unknown, comoArchivo = false) {
  const cabeceras: Record<string, string> = {}
  const t = token.leer()
  if (t) cabeceras.Authorization = `Bearer ${t}`
  if (cuerpo !== undefined) cabeceras['Content-Type'] = 'application/json'

  let resp: Response
  try {
    resp = await fetch(`${BASE}${ruta}`, {
      method: metodo,
      headers: cabeceras,
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    })
  } catch {
    throw new ErrorApi(0, 'No hay conexión con el servidor. Revise que el backend esté prendido.')
  }

  if (!resp.ok) {
    let datos: { detail?: unknown; campos?: Record<string, string> } = {}
    try { datos = await resp.json() } catch { /* respuesta sin JSON */ }
    const mensaje = typeof datos.detail === 'string' ? datos.detail : 'Algo salió mal. Intente de nuevo.'
    if (resp.status === 401 && t) alVencerSesion()
    throw new ErrorApi(resp.status, mensaje, datos.campos ?? {})
  }
  if (comoArchivo) return resp
  if (resp.status === 204) return null
  return resp.json()
}

export const api = {
  get: <T>(ruta: string) => pedir('GET', ruta) as Promise<T>,
  post: <T>(ruta: string, cuerpo?: unknown) => pedir('POST', ruta, cuerpo ?? {}) as Promise<T>,
  put: <T>(ruta: string, cuerpo: unknown) => pedir('PUT', ruta, cuerpo) as Promise<T>,
  patch: <T>(ruta: string, cuerpo: unknown) => pedir('PATCH', ruta, cuerpo) as Promise<T>,
  del: (ruta: string) => pedir('DELETE', ruta) as Promise<null>,

  /** Descarga un archivo (informe PDF o Word) y lo guarda en el computador */
  async descargar(ruta: string, cuerpo: unknown, nombrePorDefecto: string) {
    const resp = (await pedir('POST', ruta, cuerpo, true)) as Response
    const disp = resp.headers.get('Content-Disposition') ?? ''
    const nombre = /filename="?([^"]+)"?/.exec(disp)?.[1] ?? nombrePorDefecto
    const url = URL.createObjectURL(await resp.blob())
    const a = document.createElement('a')
    a.href = url
    a.download = nombre
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  },
}

/** Arma "?a=1&b=2" sin los valores vacíos */
export function consulta(params: Record<string, string | number | boolean | undefined | null>) {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') q.set(k, String(v))
  }
  const texto = q.toString()
  return texto ? `?${texto}` : ''
}
