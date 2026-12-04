/*
  AgroAlert - Tipos de los datos que manda la API
  (mismo formato que backend/app/esquemas/salidas.py)
*/

export type Permiso =
  | 'simulaciones.usar' | 'parcelas.gestionar' | 'informes.generar'
  | 'bibliotecas.propias' | 'bibliotecas.sistema' | 'datos.ver_todos'
  | 'usuarios.gestionar' | 'roles.gestionar' | 'parametros.gestionar' | 'bitacora.ver'

export interface Usuario {
  id: number
  nombre: string
  correo: string
  activo: boolean
  rol: { id: number; nombre: string }
  creado_en: string
  ultimo_ingreso: string | null
  permisos?: Permiso[]
}

export interface Propio { del_sistema: boolean; editable: boolean }

export interface Etapa { id: number; orden: number; nombre: string; kc: number; dias: number }
export interface Cultivo extends Propio {
  id: number; nombre: string; humedad_ideal_pct: number; descripcion: string | null; etapas: Etapa[]
}
export interface Clima extends Propio {
  id: number; nombre: string; temp_max_c: number; temp_min_c: number; humedad_relativa_pct: number
  lluvia_mm: number; horas_sol: number; descripcion: string | null; eto_mm: number | null
}
export type TipoRiego = 'goteo' | 'aspersion' | 'microaspersion' | 'pivot' | 'gravedad'
export interface SistemaRiego extends Partial<Propio> {
  id: number; nombre: string; tipo: TipoRiego; eficiencia_pct: number; caudal_emisor_lh: number
  emisores_m2: number; caudal_m2_lh: number; descripcion: string | null
}
export interface SensorConectado {
  sensor_id: number; codigo: string; nombre: string; modelo: string; unidad: string; senal: string; pin: string
}
export interface Microcontrolador {
  id: number; nombre: string; chip: string; voltaje_v: number; pines_analogicos: number
  pines_digitales: number; frecuencia_lectura_s: number; descripcion: string | null
  sensores: SensorConectado[]
}
export interface TipoSuelo { id: number; nombre: string; descripcion: string | null }

export type Estado = 'PENDIENTE' | 'CALCULADA' | 'EN_CURSO' | 'PAUSADA' | 'TERMINADA' | 'AGUA_AGOTADA' | 'DETENIDA'

export interface UltimaSim {
  id: number; estado: Estado; minuto_actual: number; minuto_fin: number | null
  litros_necesarios: number | null; reserva_tanque_l: number; hora_inicio: string
}
export interface Sector {
  id: number; parcela_id: number; nombre: string; orden: number; area_m2: number; valvula: string
  cultivo: { id: number; nombre: string; humedad_ideal_pct: number }
  etapa: { id: number; nombre: string; kc: number }
  sistema: { id: number; nombre: string; tipo: TipoRiego }
  /** Humedad del suelo ahora (ya descontado lo que se ha secado); null = nunca se ha regado */
  humedad_pct: number | null; humedad_en: string | null; perdida_pct_dia: number | null
  ultima?: UltimaSim | null
}
export interface Parcela {
  id: number; nombre: string; area_m2: number; ubicacion: string | null
  tipo_suelo: { id: number; nombre: string }; dueno: { id: number; nombre: string }
  editable: boolean; area_sectores_m2: number; creado_en: string; sectores: Sector[]
  /** El tanque de la parcela: lo comparten todos sus sectores */
  tanque_capacidad_l: number; tanque_nivel_l: number
}

export interface ResultadoCalculo {
  eto_mm: number; kc: number; etc_mm: number; lluvia_efectiva_mm: number; riego_neto_mm: number
  riego_bruto_mm: number; litros_necesarios: number; caudal_total_lh: number; duracion_min: number
  reserva_l: number; alcanza_reserva: boolean; minutos_hasta_vaciar: number | null
  deficit_pct: number
  sistema: SistemaRiego
}
/** El resumen del formulario: además del cálculo, cómo está el campo ahora */
export interface Previsualizacion extends ResultadoCalculo {
  humedad_actual_pct: number; humedad_medida: boolean; humedad_ideal_pct: number
  tanque_capacidad_l: number; riego_activo: { id: number; estado: Estado; sector: string } | null
}

export type TipoAlerta = 'RIEGO_TERMINADO' | 'AGUA_AGOTADA' | 'TANQUE_BAJO'
export interface AlertaSim { id: number; tipo: TipoAlerta; minuto: number; mensaje: string; creada_en: string; leida: boolean }
export interface Alerta extends AlertaSim {
  simulacion_id: number; parcela: { id: number; nombre: string }; sector: { id: number; nombre: string }
}

export interface Simulacion {
  id: number; estado: Estado; minuto_actual: number; minuto_fin: number | null; hora_inicio: string
  creado_en: string; finalizada_en: string | null; reserva_tanque_l: number; tanque_capacidad_l: number; editable: boolean
  usuario: { id: number; nombre: string }
  parcela: { id: number; nombre: string }
  sector: { id: number; nombre: string; valvula: string; area_m2: number }
  cultivo: { id: number; nombre: string; etapa: string }
  clima: { id: number; nombre: string }
  sistema: { id: number; nombre: string; tipo: TipoRiego }
  microcontrolador: { id: number; nombre: string } | Microcontrolador
  litros_necesarios: number | null; duracion_min: number | null; alcanza_reserva: boolean | null
  calculo?: {
    eto_mm: number; kc: number; etc_mm: number; lluvia_mm: number; lluvia_efectiva_pct: number
    lluvia_efectiva_mm: number; riego_neto_mm: number; riego_bruto_mm: number; eficiencia_pct: number
    area_m2: number; litros_necesarios: number; caudal_total_lh: number; duracion_min: number
    humedad_inicial_pct: number; humedad_ideal_pct: number; umbral_tanque_pct: number; metodo_eto: string
    deficit_pct: number
  } | null
  alertas?: AlertaSim[]
}

export interface Lectura {
  minuto: number; litros_usados: number; nivel_tanque_l: number | null
  humedad_suelo_pct: number | null; temperatura_c: number | null; caudal_lmin: number | null
}
export interface Series {
  simulacion_id: number; estado: Estado; minuto_actual: number; minuto_fin: number | null
  reserva_tanque_l: number; umbral_tanque_pct: number | null; humedad_ideal_pct: number
  lecturas: Lectura[]; alertas: { tipo: TipoAlerta; minuto: number; mensaje: string }[]
}

export interface Pagina<T> { total: number; pagina: number; por_pagina: number; filas: T[] }

export const NOMBRE_ESTADO: Record<Estado, string> = {
  PENDIENTE: 'Pendiente', CALCULADA: 'Calculada', EN_CURSO: 'Regando', PAUSADA: 'Pausada',
  TERMINADA: 'Terminada', AGUA_AGOTADA: 'Agua agotada', DETENIDA: 'Detenida',
}
export const NOMBRE_ALERTA: Record<TipoAlerta, string> = {
  RIEGO_TERMINADO: 'Riego terminado', AGUA_AGOTADA: 'Agua agotada', TANQUE_BAJO: 'Tanque bajo',
}
export const NOMBRE_RIEGO: Record<TipoRiego, string> = {
  goteo: 'Goteo', aspersion: 'Aspersión', microaspersion: 'Microaspersión', pivot: 'Pívot central', gravedad: 'Gravedad por surcos',
}
