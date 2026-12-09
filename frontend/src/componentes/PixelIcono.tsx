/*
  AgroAlert - Íconos en pixel art dibujados por el equipo
  ---------------------------------------------------------------------------
  Cada ícono es una cuadrícula de letras; cada letra es un color de la paleta
  y el punto (.) es transparente. Se dibujan como <rect> en un SVG con
  shape-rendering="crispEdges" para que los píxeles queden nítidos a cualquier
  tamaño. No se usa ninguna imagen ni recurso del videojuego.
*/
import type { ReactElement } from 'react'

const PALETA: Record<string, string> = {
  A: '#1f6f99', B: '#3FA7E0', C: '#bfe7ff', Y: '#F5C542', O: '#F5A623', W: '#ffffff',
  E: '#cfe8f5', G: '#4CAF50', D: '#2e7d32', T: '#5B3A29', L: '#8b5a3c', K: '#2b1d14',
  S: '#6b4a2f', F: '#f1c7a0', P: '#FFF4D6', R: '#c0392b', M: '#9e9e9e', N: '#d9d9d9',
}

const ICONOS = {
  gota: [
    '....AA....', '....AA....', '...ABBA...', '...ABBA...', '..ABBBBA..',
    '.ABCBBBBA.', '.ABCBBBBA.', '.ABBBBBBA.', '..ABBBBA..', '...AAAA...',
  ],
  sol: [
    '....Y.....', '.Y..Y..Y..', '..YOOOY...', '..OYYYO...', 'YYOYYYOYY.',
    '..OYYYO...', '..YOOOY...', '.Y..Y..Y..', '....Y.....', '..........',
  ],
  nube: [
    '..........', '...WWW....', '..WWWWW...', '.WWWWWWWW.', 'WWWWWWWWWW',
    'WEEEEEEEEW', '.EEEEEEEE.', '..........',
  ],
  planta: [
    '...G......', '..GGG.DD..', '..GGGDDD..', '...GDDD...', '....D.....',
    '....D.....', '....D.....', 'TTTTTTTTTT', 'LTLTLTLTLT', 'TTTTTTTTTT',
  ],
  campana: [
    '....OO....', '...OYYO...', '..OYYYYO..', '..OYYYYO..', '..OYYYYO..',
    '.OYYYYYYO.', 'OYYYYYYYYO', 'OOOOOOOOOO', '....OO....', '..........',
  ],
  tanque: [
    '.KKKKKKKK.', '.KNNNNNNK.', '.KNNNNNNK.', '.KBBBBBBK.', '.KBCBBBBK.',
    '.KBBBBBBK.', '.KBBBBBBK.', '.KKKKKKKK.', '..K....K..', '..K....K..',
  ],
  grafica: [
    'K.........', 'K......GG.', 'K......GG.', 'K...BB.GG.', 'K...BB.GG.',
    'K.OOBB.GG.', 'K.OOBB.GG.', 'KKKKKKKKKK',
  ],
  documento: [
    '.TTTTTTT..', '.TPPPPPPT.', '.TPTTTTPT.', '.TPPPPPPT.', '.TPTTTTPT.',
    '.TPPPPPPT.', '.TPTTPPPT.', '.TPPPPPPT.', '.TTTTTTTT.',
  ],
  engranaje: [
    '...MM....', '.M.MM.M..', '..MMMMM..', 'MMMM.MMMM', 'MMM...MMM',
    'MMMM.MMMM', '..MMMMM..', '.M.MM.M..', '...MM....',
  ],
  usuario: [
    '...SSSS...', '..SSSSSS..', '..SFFFFS..', '..FKFFKF..', '..FFFFFF..',
    '...FFFF...', '..GGGGGG..', '.GGGGGGGG.', '.GGGGGGGG.',
  ],
  valvula: [
    '..RRRRR...', '.R..R..R..', '.RRRRRRR..', '.R..R..R..', '..RRRRR...',
    '....K.....', 'KKKKKKKKKK', 'KMMMMMMMMK', 'KKKKKKKKKK',
  ],
  cofre: [
    '.TTTTTTTT.', 'TLLLLLLLLT', 'TLLLLLLLLT', 'TTTTYYTTTT', 'TLLLYYLLLT',
    'TLLLLLLLLT', 'TLLLLLLLLT', 'TTTTTTTTTT',
  ],
  alerta: [
    '....OO....', '...OOOO...', '...OKKO...', '..OOKKOO..', '..OOKKOO..',
    '.OOOKKOOO.', '.OOOOOOOO.', 'OOOOKKOOOO', 'OOOOOOOOOO',
  ],
  tractor: [
    '..........', '.....KKK..', '.....KCK..', '.RRRRRRRR.', '.RRRRRRRRR',
    '.RRRRRRRRR', 'KKK...KKK.', 'KMK...KMK.', 'KKK...KKK.',
  ],
  mapa: [
    'PPPTPPPTPP', 'PGGTPBBTPP', 'PGGTPBBTGG', 'PPPTPPPTGG', 'PBBTGGGTPP',
    'PBBTGGGTPP', 'PPPTPPPTPP',
  ],
  candado: [
    '...KKKK...', '..K....K..', '..K....K..', '.YYYYYYYY.', '.YOOOOOOY.',
    '.YOOKKOOY.', '.YOOKKOOY.', '.YOOOOOOY.', '.YYYYYYYY.',
  ],
  balanza: [
    '....K.....', 'KKKKKKKKK.', 'K...K...K.', 'K...K...K.', 'OOO.K.BBB.',
    '....K.....', '...KKK....', '..KKKKK...',
  ],
  ojo: [
    '..........', '...KKKK...', '.KKWWWWKK.', 'KWWWBBWWWK', 'KWWBKKBWWK',
    'KWWWBBWWWK', '.KKWWWWKK.', '...KKKK...',
  ],
  ojoCerrado: [
    '..........', '..........', '..........', 'K........K', '.KK....KK.',
    '...KKKK...', '..K.K.K.K.', '..........',
  ],
  check: [
    '.........G', '........GG', '.......GG.', 'G.....GG..', 'GG...GG...',
    '.GG.GG....', '..GGG.....', '...G......',
  ],
} as const

export type NombreIcono = keyof typeof ICONOS

export function PixelIcono({ nombre, tam = 20, titulo, className }: {
  nombre: NombreIcono; tam?: number; titulo?: string; className?: string
}) {
  const filas = ICONOS[nombre]
  const ancho = Math.max(...filas.map((f) => f.length))
  const rects: ReactElement[] = []
  filas.forEach((fila, y) => {
    // une los píxeles seguidos del mismo color en un solo rectángulo
    let x = 0
    while (x < fila.length) {
      const c = fila[x]
      let fin = x
      while (fin + 1 < fila.length && fila[fin + 1] === c) fin++
      if (c !== '.') rects.push(<rect key={`${x}-${y}`} x={x} y={y} width={fin - x + 1} height={1} fill={PALETA[c]} />)
      x = fin + 1
    }
  })
  return (
    <svg className={`pixel-icono ${className ?? ''}`} width={tam} height={(tam * filas.length) / ancho}
      viewBox={`0 0 ${ancho} ${filas.length}`} shapeRendering="crispEdges"
      role={titulo ? 'img' : undefined} aria-label={titulo} aria-hidden={titulo ? undefined : true}>
      {titulo && <title>{titulo}</title>}
      {rects}
    </svg>
  )
}
