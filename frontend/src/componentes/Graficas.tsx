/*
  AgroAlert - Gráficas con los colores del tema pixel (F15)
  ---------------------------------------------------------------------------
  Usa Chart.js con líneas escalonadas (parecen hechas de bloques) y marca con
  una línea naranja punteada el minuto de cada alerta (plugin annotation).
*/
import {
  BarElement, CategoryScale, Chart as ChartJS, Filler, Legend, LinearScale, LineElement,
  PointElement, Tooltip, type ChartOptions,
} from 'chart.js'
import annotationPlugin from 'chartjs-plugin-annotation'
import { Bar, Line } from 'react-chartjs-2'
import type { Lectura, Series } from '../api/tipos'
import { NOMBRE_ALERTA } from '../api/tipos'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, Filler, Tooltip, Legend, annotationPlugin)
ChartJS.defaults.color = '#FFF4D6'
ChartJS.defaults.font.family = 'Roboto, sans-serif'
ChartJS.defaults.borderColor = 'rgba(255, 244, 214, 0.12)'

export const COLORES = { agua: '#3FA7E0', pasto: '#4CAF50', naranja: '#F5A623', cielo: '#87CEEB', crema: '#FFF4D6', rojo: '#d9534f', tierra: '#c08a63' }

interface Linea { nombre: string; campo: keyof Lectura; color: string; relleno?: boolean }

function lineasAlerta(alertas: Series['alertas']) {
  return Object.fromEntries(alertas.map((a, i) => [`alerta${i}`, {
    type: 'line' as const, xMin: a.minuto, xMax: a.minuto, borderColor: COLORES.naranja, borderWidth: 2, borderDash: [6, 4],
    label: { display: true, content: NOMBRE_ALERTA[a.tipo], position: 'start' as const, backgroundColor: '#5B3A29', color: '#FFF4D6', font: { size: 11 } },
  }]))
}

export function GraficaLecturas({ lecturas, lineas, alertas = [], unidad, limite, minimo, maximo, alto }: {
  lecturas: Lectura[]; lineas: Linea[]; alertas?: Series['alertas']; unidad: string
  limite?: { valor: number; texto: string }; minimo?: number; maximo?: number; alto?: number
}) {
  const anotaciones: Record<string, unknown> = lineasAlerta(alertas)
  if (limite) {
    anotaciones.limite = {
      type: 'line', yMin: limite.valor, yMax: limite.valor, borderColor: COLORES.pasto, borderWidth: 2, borderDash: [2, 3],
      label: { display: true, content: limite.texto, position: 'end', backgroundColor: '#2e7d32', color: '#fff', font: { size: 11 } },
    }
  }
  const opciones: ChartOptions<'line'> = {
    responsive: true, maintainAspectRatio: false, animation: false,
    interaction: { mode: 'index', intersect: false },
    scales: {
      x: { type: 'linear', title: { display: true, text: 'Minuto del riego' }, ticks: { precision: 0 } },
      y: { title: { display: true, text: unidad }, min: minimo, max: maximo, beginAtZero: minimo === undefined },
    },
    plugins: {
      legend: { display: lineas.length > 1, labels: { boxWidth: 12 } },
      tooltip: { callbacks: { title: (it) => `Minuto ${it[0]?.parsed.x}` } },
      annotation: { annotations: anotaciones as never },
    },
  }
  return (
    <div className="chart-caja" style={alto ? { height: alto } : undefined}>
      <Line options={opciones} data={{
        datasets: lineas.map((l) => ({
          label: l.nombre, borderColor: l.color, backgroundColor: `${l.color}33`, fill: !!l.relleno,
          stepped: true, borderWidth: 3, pointRadius: 0,
          data: lecturas.filter((x) => x[l.campo] !== null).map((x) => ({ x: x.minuto, y: x[l.campo] as number })),
        })),
      }} />
    </div>
  )
}

export function GraficaBarras({ etiquetas, series, unidad, alto }: {
  etiquetas: string[]; series: { nombre: string; valores: number[]; colores: string | string[] }[]; unidad: string; alto?: number
}) {
  return (
    <div className="chart-caja" style={alto ? { height: alto } : undefined}>
      <Bar options={{
        responsive: true, maintainAspectRatio: false, animation: false,
        scales: { y: { beginAtZero: true, title: { display: true, text: unidad } } },
        plugins: { legend: { display: series.length > 1 } },
      }} data={{
        labels: etiquetas,
        datasets: series.map((s) => ({ label: s.nombre, data: s.valores, backgroundColor: s.colores, borderColor: '#2b1d14', borderWidth: 2 })),
      }} />
    </div>
  )
}
