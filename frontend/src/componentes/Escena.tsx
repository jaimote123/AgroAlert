/*
  AgroAlert - El "mundo" del cultivo en pixel art (inicio y simulación)
  ---------------------------------------------------------------------------
  Vista de lado, como un mundo 2D: cielo, pasto y tierra. A la izquierda el
  tanque; de él sale la tubería con una válvula por sector (zona A, B, C...).
  Debajo de cada válvula van los emisores, las plantas y un letrero de madera
  con el nombre del sector (para que se entienda sin depender del color).

  Todo se dibuja con rectángulos en un SVG; 1 unidad = 1 píxel del dibujo.
  Los colores cambian con el estado:
    * tierra más oscura = más húmeda
    * plantas más verdes = más cerca de la humedad ideal
    * gotas cayendo = el sector se está regando
*/
import type { TipoRiego } from '../api/tipos'

export interface SectorEscena {
  id: number
  nombre: string
  valvula: string
  sistemaTipo: TipoRiego
  sistemaNombre: string
  regando: boolean
  humedad: number        // 0 a 100: qué tan húmeda se ve la tierra
  vigor: number          // 0 a 1: qué tan verdes se ven las plantas
  etiqueta?: string      // texto encima de la válvula (estado o porcentaje)
  marca?: 'ok' | 'agua' | 'bajo' | null
}

const ANCHO_SECTOR = 56
const ALTO = 80
const SUELO = 50

/** Mezcla dos colores #rrggbb (t = 0 → a, t = 1 → b) */
function mezclar(a: string, b: string, t: number) {
  const x = Math.min(Math.max(t, 0), 1)
  const ca = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16))
  const cb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16))
  return `#${ca.map((v, i) => Math.round(v + (cb[i] - v) * x).toString(16).padStart(2, '0')).join('')}`
}

/** Números "al azar" que siempre salen iguales, para las piedritas de la tierra */
function semilla(n: number) {
  const x = Math.sin(n * 9301 + 49297) * 233280
  return x - Math.floor(x)
}

function Planta({ x, vigor }: { x: number; vigor: number }) {
  const hoja = mezclar('#b8a23a', '#4CAF50', vigor)
  const oscura = mezclar('#8a7a2a', '#2e7d32', vigor)
  return (
    <g>
      <rect x={x + 2} y={SUELO - 7} width={1} height={7} fill={oscura} />
      <rect x={x} y={SUELO - 7} width={2} height={2} fill={hoja} />
      <rect x={x + 3} y={SUELO - 9} width={2} height={2} fill={hoja} />
      <rect x={x + 1} y={SUELO - 10} width={2} height={2} fill={hoja} />
      <rect x={x + 3} y={SUELO - 5} width={2} height={1} fill={oscura} />
    </g>
  )
}

function Sector({ s, x0, alClic }: { s: SectorEscena; x0: number; alClic?: (id: number) => void }) {
  const cx = x0 + 25
  const tierra = mezclar('#a0683f', '#3e271b', s.humedad / 100)
  const emisores = s.sistemaTipo === 'goteo' ? [6, 14, 22, 30, 38, 44]
    : s.sistemaTipo === 'gravedad' ? [] : [10, 25, 40]
  return (
    <g className={alClic ? 'sector-clic' : undefined} onClick={alClic ? () => alClic(s.id) : undefined}
      role={alClic ? 'button' : undefined} aria-label={alClic ? `Ver ${s.nombre}` : undefined}>
      {/* zona del sector (para el clic y el borde al pasar el mouse) */}
      <rect className="marco-sector" x={x0} y={16} width={50} height={60} fill="transparent" stroke="transparent" strokeWidth={0.8} />
      {/* válvula sobre la tubería */}
      <rect x={cx - 1} y={30} width={2} height={3} fill="#2b1d14" />
      <rect x={cx - 3} y={26} width={6} height={1} fill="#c0392b" />
      <rect x={cx - 3} y={28} width={6} height={1} fill="#c0392b" />
      <rect x={cx - 3} y={26} width={1} height={3} fill="#c0392b" />
      <rect x={cx + 2} y={26} width={1} height={3} fill="#c0392b" />
      <rect x={cx - 1} y={26} width={2} height={3} fill="#c0392b" />
      {s.etiqueta && <text x={cx} y={23} fontSize={3.6} textAnchor="middle" fill="#2b1d14">{s.etiqueta}</text>}
      {s.marca === 'ok' && <path d={`M${cx + 5} ${27}h1v1h1v-1h1v-1h1v-1h1v1h-1v1h-1v1h-1v1h-1v-1h-1z`} fill="#2e7d32" />}
      {s.marca === 'agua' && <g fill="#c0392b"><rect x={cx + 6} y={23} width={1.5} height={4} /><rect x={cx + 6} y={28} width={1.5} height={1.5} /></g>}
      {s.marca === 'bajo' && <g fill="#b87500"><rect x={cx + 6} y={23} width={1.5} height={4} /><rect x={cx + 6} y={28} width={1.5} height={1.5} /></g>}

      {/* bajante y barra de emisores (en gravedad el agua corre por los surcos) */}
      {s.sistemaTipo !== 'gravedad' && (
        <>
          <rect x={cx - 0.5} y={33} width={1} height={3} fill="#7d7d7d" />
          <rect x={x0 + 4} y={36} width={42} height={1.2} fill="#7d7d7d" />
          {s.sistemaTipo === 'pivot' && (
            <>
              <rect x={x0 + 4} y={37} width={1} height={SUELO - 37} fill="#5d5d5d" />
              <rect x={x0 + 45} y={37} width={1} height={SUELO - 37} fill="#5d5d5d" />
              <rect x={x0 + 3} y={SUELO - 2} width={3} height={2} fill="#2b1d14" />
              <rect x={x0 + 44} y={SUELO - 2} width={3} height={2} fill="#2b1d14" />
            </>
          )}
          {emisores.map((e) => <rect key={e} x={x0 + e} y={37} width={1.4} height={1} fill="#2b1d14" />)}
        </>
      )}

      {/* tierra labrada y plantas */}
      <rect x={x0 + 1} y={SUELO} width={48} height={6} fill={tierra} />
      {[0, 1, 2, 3, 4, 5].map((k) => <rect key={k} x={x0 + 3 + k * 8} y={SUELO + 1} width={5} height={1} fill={mezclar(tierra, '#2b1d14', 0.35)} />)}
      {s.sistemaTipo === 'gravedad' && s.regando && [0, 1, 2, 3, 4].map((k) => (
        <rect key={k} className="chorro" x={x0 + 7 + k * 8} y={SUELO} width={2} height={2} fill="#3FA7E0" />
      ))}
      {[0, 1, 2, 3, 4, 5].map((k) => <Planta key={k} x={x0 + 3 + k * 8} vigor={s.vigor} />)}

      {/* gotas */}
      {s.regando && s.sistemaTipo !== 'gravedad' && emisores.flatMap((e, i) => [0, 1].map((j) => (
        <rect key={`${e}-${j}`} className="gota-cae" x={x0 + e + (s.sistemaTipo === 'goteo' ? 0.2 : (j ? 2 : -2))} y={38}
          width={1} height={1.6} fill="#3FA7E0" style={{ animationDelay: `${(i * 0.17 + j * 0.45) % 0.9}s` }} />
      )))}

      {/* letrero de madera */}
      <rect x={cx - 0.5} y={SUELO + 6} width={1.5} height={4} fill="#3e271b" />
      <rect x={x0 + 6} y={SUELO + 9} width={38} height={14} fill="#8b5a3c" stroke="#2b1d14" strokeWidth={0.8} />
      <rect x={x0 + 7} y={SUELO + 10} width={36} height={1} fill="#a87452" />
      <text x={cx} y={SUELO + 15.5} fontSize={5} textAnchor="middle" fill="#FFF4D6">{s.nombre}</text>
      <text x={cx} y={SUELO + 20.5} fontSize={3.3} textAnchor="middle" fill="#f3dfb8">{s.sistemaNombre}</text>
    </g>
  )
}

export function Escena({ sectores, tanquePct = 100, hora, alClicSector, titulo }: {
  sectores: SectorEscena[]; tanquePct?: number; hora?: number; alClicSector?: (id: number) => void; titulo: string
}) {
  const ancho = Math.max(24 + sectores.length * ANCHO_SECTOR + 4, 140)
  const noche = hora !== undefined && (hora < 6 || hora >= 18.5)
  const cielo = noche ? '#2c3e66' : '#87CEEB'
  // el sol recorre el cielo de 6 a. m. a 6 p. m.
  const avanceSol = hora === undefined ? 0.8 : Math.min(Math.max((hora - 6) / 12.5, 0), 1)
  const solX = 20 + avanceSol * (ancho - 40)
  const solY = 14 - Math.sin(avanceSol * Math.PI) * 8
  const nivel = Math.min(Math.max(tanquePct, 0), 100)
  const altoAgua = (22 * nivel) / 100
  const piedras = Array.from({ length: Math.floor(ancho / 4) }, (_, i) => ({
    x: Math.floor(semilla(i) * ancho), y: SUELO + 4 + Math.floor(semilla(i + 99) * 25), clara: semilla(i + 7) > 0.5,
  }))

  return (
    <svg className="escena" viewBox={`0 0 ${ancho} ${ALTO}`} shapeRendering="crispEdges" role="img" aria-label={titulo}
      style={{ minWidth: Math.min(sectores.length * 170, 900) }}>
      <title>{titulo}</title>
      <rect width={ancho} height={SUELO} fill={cielo} />
      {noche
        ? [11, 37, 63, 90, 121, 150].filter((x) => x < ancho).map((x, i) => <rect key={x} x={x} y={4 + (i % 3) * 5} width={1} height={1} fill="#fff4d6" />)
        : (
          <g>
            <rect x={solX - 3} y={solY - 3} width={6} height={6} fill="#F5C542" />
            <rect x={solX - 2} y={solY - 4} width={4} height={8} fill="#F5C542" />
            <rect x={solX - 4} y={solY - 2} width={8} height={4} fill="#F5C542" />
            <rect x={solX - 1} y={solY - 1} width={2} height={2} fill="#ffe08a" />
          </g>
        )}
      <g className="nube-mueve" fill={noche ? '#566a94' : '#ffffff'}>
        <rect x={10} y={7} width={14} height={3} /><rect x={13} y={5} width={7} height={2} /><rect x={12} y={10} width={10} height={1} fill={noche ? '#4a5d85' : '#cfe8f5'} />
      </g>

      {/* suelo */}
      <rect y={SUELO} width={ancho} height={ALTO - SUELO} fill="#5B3A29" />
      <rect y={SUELO} width={ancho} height={2} fill="#4CAF50" />
      <rect y={SUELO + 2} width={ancho} height={1} fill="#2e7d32" />
      {Array.from({ length: Math.floor(ancho / 5) }, (_, i) => <rect key={i} x={i * 5 + 1} y={SUELO - 1} width={1} height={1} fill="#4CAF50" />)}
      {piedras.map((p, i) => <rect key={i} x={p.x} y={p.y} width={1} height={1} fill={p.clara ? '#7a5038' : '#3e271b'} />)}

      {/* tanque */}
      <rect x={3} y={24} width={14} height={26} fill="#2b1d14" />
      <rect x={4} y={25} width={12} height={24} fill="#9e9e9e" />
      <rect x={5} y={26} width={10} height={22} fill="#d9d9d9" />
      <rect x={5} y={26 + 22 - altoAgua} width={10} height={altoAgua} fill={nivel < 20 ? '#F5A623' : '#3FA7E0'} />
      {altoAgua > 1 && <rect x={6} y={26 + 22 - altoAgua} width={2} height={Math.min(altoAgua, 6)} fill="#bfe7ff" />}
      <text x={10} y={22} fontSize={3.6} textAnchor="middle" fill={noche ? '#fff4d6' : '#2b1d14'}>{Math.round(nivel)} %</text>

      {/* tubería principal */}
      <rect x={17} y={30} width={ancho - 21} height={2.4} fill="#7d7d7d" />
      <rect x={17} y={30} width={ancho - 21} height={0.8} fill="#b5b5b5" />

      {sectores.map((s, i) => <Sector key={s.id} s={s} x0={24 + i * ANCHO_SECTOR} alClic={alClicSector} />)}
    </svg>
  )
}
