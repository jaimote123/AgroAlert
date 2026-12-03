/* AgroAlert - Formatos en español de Colombia: números, fechas y duraciones */

export function num(valor: number | null | undefined, decimales = 0) {
  if (valor === null || valor === undefined || Number.isNaN(valor)) return '—'
  return valor.toLocaleString('es-CO', { minimumFractionDigits: decimales, maximumFractionDigits: decimales })
}

export function fecha(iso: string | null | undefined, conHora = true) {
  if (!iso) return '—'
  const d = new Date(iso)
  return d.toLocaleString('es-CO', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    ...(conHora ? { hour: '2-digit', minute: '2-digit', hour12: true } : {}),
  })
}

export function duracion(minutos: number | null | undefined) {
  if (minutos === null || minutos === undefined) return '—'
  const total = Math.round(minutos)
  const h = Math.floor(total / 60)
  const m = total % 60
  return h ? `${h} h ${m} min` : `${m} min`
}

/** Hora del reloj sumándole minutos a la hora de inicio */
export function horaMas(iso: string, minutos: number) {
  const d = new Date(new Date(iso).getTime() + minutos * 60000)
  return d.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hour12: true })
}

/** Valor para un <input type="datetime-local"> con la hora actual redondeada */
export function ahoraLocal() {
  const d = new Date()
  d.setSeconds(0, 0)
  d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5)
  const z = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`
}
