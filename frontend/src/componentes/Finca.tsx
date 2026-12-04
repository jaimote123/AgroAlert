/*
  AgroAlert - Piezas del "campo real": el tanque de la parcela y la humedad de cada sector
  ---------------------------------------------------------------------------
  Lo que pasa en un riego queda guardado (backend/app/servicios/campo.py):
   * el tanque baja con cada riego y solo se llena cuando el usuario lo llena;
   * el suelo queda húmedo después de regar y se va secando con los días.
  Estas piezas lo muestran igual en el inicio, en parcelas y al simular.
*/
import { useState } from 'react'
import { api } from '../api/cliente'
import { num } from '../api/formato'
import type { Parcela } from '../api/tipos'
import { Aviso } from './comunes'
import { PixelIcono } from './PixelIcono'

export type EstadoSuelo = 'SECO' | 'REGULAR' | 'HUMEDO'
export const NOMBRE_SUELO: Record<EstadoSuelo, string> = { SECO: 'Necesita riego', REGULAR: 'Algo seco', HUMEDO: 'Bien regado' }
const TANQUE_BAJO_PCT = 20

/** Qué tan cerca está el suelo de la humedad ideal: 0 = nada, 1 = ya la tiene */
export function cercania(humedad: number, ideal: number) {
  return Math.max(0, Math.min(1, humedad / Math.max(ideal, 1)))
}

export function estadoSuelo(humedad: number | null | undefined, ideal: number): EstadoSuelo | null {
  if (humedad == null) return null
  const c = humedad / Math.max(ideal, 1)
  return c >= 0.9 ? 'HUMEDO' : c >= 0.65 ? 'REGULAR' : 'SECO'
}

/** Cómo se ven la tierra (0 a 100) y las plantas (0 a 1) en la escena */
export function aspectoSuelo(humedad: number | null | undefined, ideal: number) {
  if (humedad == null) return { humedad: 20, vigor: 0.4 }
  const c = cercania(humedad, ideal)
  return { humedad: 10 + 80 * c, vigor: 0.25 + 0.75 * c }
}

export function pctTanque(nivel: number, capacidad: number) {
  return capacidad > 0 ? Math.max(0, Math.min(100, (nivel / capacidad) * 100)) : 0
}

export function EtiquetaSuelo({ humedad, ideal }: { humedad: number | null | undefined; ideal: number }) {
  const estado = estadoSuelo(humedad, ideal)
  return estado
    ? <span className={`estado estado-${estado}`}>{NOMBRE_SUELO[estado]}</span>
    : <span className="estado estado-PENDIENTE">Nunca regado</span>
}

/** Barra con la humedad del suelo de un sector comparada con la ideal del cultivo */
export function HumedadSector({ humedad, ideal }: { humedad: number | null | undefined; ideal: number }) {
  const estado = estadoSuelo(humedad, ideal)
  return (
    <div>
      <div className="d-flex justify-content-between align-items-center small gap-2 flex-wrap">
        <span>
          Humedad del suelo: <strong>{humedad == null ? 'sin medir' : `${num(humedad, 1)} %`}</strong>
          <span className="text-crema-suave"> · ideal {num(ideal)} %</span>
        </span>
        <EtiquetaSuelo humedad={humedad} ideal={ideal} />
      </div>
      <div className="progress progress-fina mt-1" role="progressbar" aria-label="Humedad del suelo"
        aria-valuenow={Math.round(humedad ?? 0)} aria-valuemin={0} aria-valuemax={100}>
        <div className={`progress-bar ${estado === 'SECO' ? 'barra-baja' : 'barra-humedad'}`} style={{ width: `${Math.min(humedad ?? 0, 100)}%` }} />
      </div>
    </div>
  )
}

/** El tanque de la parcela, con los botones para llenarlo o agregarle agua */
export function TanqueParcela({ parcela, puedeLlenar, alCambiar }: {
  parcela: Pick<Parcela, 'id' | 'tanque_nivel_l' | 'tanque_capacidad_l'>; puedeLlenar: boolean; alCambiar: (p: Parcela) => void
}) {
  const [litros, setLitros] = useState('')
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const nivel = parcela.tanque_nivel_l
  const capacidad = parcela.tanque_capacidad_l
  const pct = pctTanque(nivel, capacidad)

  const cambiar = async (accion: 'llenar' | 'agregar') => {
    setError('')
    setOcupado(true)
    try {
      const p = await api.post<Parcela>(`/api/parcelas/${parcela.id}/tanque`,
        { accion, litros: accion === 'agregar' ? Number(litros) || 0 : null })
      setLitros('')
      alCambiar(p)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cambiar el tanque.')
    } finally {
      setOcupado(false)
    }
  }

  return (
    <div>
      <div className="d-flex justify-content-between align-items-center small mb-1 gap-2 flex-wrap">
        <span className="d-flex align-items-center gap-1"><PixelIcono nombre="tanque" tam={16} />Tanque de la parcela</span>
        <strong>{num(nivel)} de {num(capacidad)} L ({num(pct)} %)</strong>
      </div>
      <div className="progress" role="progressbar" aria-label="Agua en el tanque" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
        <div className={`progress-bar ${pct < TANQUE_BAJO_PCT ? 'barra-baja' : ''}`} style={{ width: `${pct}%` }} />
      </div>
      {nivel <= 0 && <div className="small mt-1" style={{ color: 'var(--aa-naranja)' }}>El tanque está vacío: no se puede regar hasta llenarlo.</div>}
      {puedeLlenar && (
        <div className="d-flex gap-2 mt-2 flex-wrap align-items-center">
          <button type="button" className="btn btn-sm btn-info" disabled={ocupado || nivel >= capacidad} onClick={() => void cambiar('llenar')}>
            <PixelIcono nombre="gota" tam={14} />Llenar tanque
          </button>
          <div className="input-group input-group-sm" style={{ maxWidth: 230 }}>
            <input type="number" min={1} step="any" inputMode="decimal" className="form-control" placeholder="Litros"
              aria-label="Litros para agregar al tanque" value={litros} onChange={(e) => setLitros(e.target.value)} />
            <button type="button" className="btn btn-outline-light" disabled={ocupado || !(Number(litros) > 0)}
              onClick={() => void cambiar('agregar')}>+ Agregar</button>
          </div>
        </div>
      )}
      {error && <div className="mt-2"><Aviso>{error}</Aviso></div>}
    </div>
  )
}
