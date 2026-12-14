import type { Item, Kind } from './engine.ts'
import type { ReactNode } from 'react'

export const colors = ['#b99aff', '#77d6bd', '#ffb86b', '#f586ac']
const faces = [
  [
    '........',
    '..#.....',
    '..##....',
    '..#+#..#',
    '..#+###*',
    '..#+++++',
    '..+*****',
    '.#*****+',
    '.#*#+++*',
    '.#*###++',
    '..#+ww#+',
    '..#+##++',
    '...#+++w',
    '....#+++',
    '.....###',
  ],
  [
    '........',
    '.....###',
    '....#***',
    '...#**++',
    '..#**+++',
    '..#*++++',
    '..#+++#+',
    '..#+###w',
    '..#+###w',
    '..#+++#w',
    '..#+##++',
    '...#+###',
    '....#+#w',
    '.....#+#',
    '......##',
  ],
  [
    '......##',
    '.....#++',
    '...###++',
    '..#****+',
    '.#**+*++',
    '.#*+*++#',
    '.#*#++#+',
    '.#*####+',
    '.#++##+#',
    '.#++++++',
    '..#++#+#',
    '..#+####',
    '...#++#+',
    '....##++',
    '......##',
  ],
  [
    '........',
    '.#......',
    '.+#.....',
    '.#*#....',
    '.#**####',
    '..#**+*+',
    '..#*++++',
    '..#++##+',
    '..#++#w#',
    '..#++###',
    '.#*#++++',
    '.#+++##w',
    '..##++#+',
    '....#+++',
    '.....###',
  ],
]
export function Avatar({ id }: { id: number }) {
  return (
    <svg
      viewBox="0 0 20 20"
      shapeRendering="crispEdges"
      className="avatar"
      style={{ backgroundColor: colors[id] + '24', color: colors[id] }}
    >
      {faces[id].map((row, y) =>
        [...row].map((v, x) =>
          v === '.' ? null : (
            <path
              key={y * 10 + x}
              fill={v === '#' ? '#17151f' : v === 'w' ? '#fff5df' : v === '*' ? '#fffc' : colors[id]}
              d={`M${x + 2} ${y + 2}h1v1h-1z M${17 - x} ${y + 2}h1v1h-1z`}
            />
          ),
        ),
      )}
    </svg>
  )
}
export function Emblem() {
  return (
    <svg className="emblem" width="42" height="42" viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <path
        fill="#ba9aff"
        d="M2 3h4v5h4v3h4V8h3V6h6v2h3v3h4V8h4V3h4v12h-3v5h-2v9h-4v4h-4v3H15v-3h-4v-4H7v-9H5v-5H2z"
      />
      <path fill="#201730" d="M10 17h4v2h4v5h-5v-2h-3zm20 0h-4v2h-4v5h5v-2h3zM15 28h3v-2h4v2h3v3H15z" />
      <path fill="#f6e5ff" d="M2 3h2v7H2zm34 0h2v7h-2zM17 6h6v2h-6z" />
    </svg>
  )
}
const black = '#161420',
  white = '#fff1d7',
  metal = '#9eabc3',
  steel = '#536078',
  light = '#e7f0fa'
const box = (x: number, y: number, w: number, h: number, fill: string) => (
  <rect x={x} y={y} width={w} height={h} fill={fill} />
)
const path = (d: string, fill: string) => <path d={d} fill={fill} />
const dot = (cx: number, cy: number, r: number, fill: string) => (
  <circle cx={cx} cy={cy} r={r} fill={fill} />
)
const art: Record<Item, ReactNode> = {
  glass: (
    <>
      {path('M14 16h5v5l-9 10H5v-5z', black)}
      {path('M15 18h3v2L9 29H6v-2z', '#bd7747')}
      {path('M14 19h2L7 28v-2z', '#f0b76d')}
      {dot(20, 12, 11, black)}
      {dot(20, 12, 10, steel)}
      {dot(20, 11, 9, light)}
      {dot(20, 12, 8, '#434461')}
      {dot(20, 12, 7, '#509eb9')}
      {dot(21, 13, 6, '#84d3e0')}
      {path('M15 10h2V8h2V6h3v2h-2v2h-2v2h-3z', white)}
      {box(16, 14, 2, 2, light)}
      {box(22, 8, 2, 2, light)}
    </>
  ),
  phone: (
    <g transform="rotate(14,16,16)">
      {box(9, 1, 4, 8, black)}
      {box(10, 1, 2, 7, metal)}
      {box(8, 6, 16, 24, black)}
      {box(10, 4, 12, 27, black)}
      {box(9, 6, 14, 23, steel)}
      {box(10, 5, 11, 23, metal)}
      {box(11, 7, 11, 20, '#374054')}
      {box(14, 6, 5, 1, black)}
      {box(12, 9, 9, 7, '#8bc97e')}
      {box(13, 10, 7, 4, '#d6eb98')}
      {box(13, 12, 3, 1, '#678a72')}
      {box(11, 17, 3, 2, '#4dd798')}
      {box(19, 17, 3, 2, '#ff6861')}
      {box(15, 17, 3, 3, light)}
      {Array.from({ length: 9 }, (_, i) => (
        <rect
          key={i}
          x={12 + 3 * (i % 3)}
          y={21 + 2 * Math.floor(i / 3)}
          width={2}
          height={1}
          fill={light}
        />
      ))}
    </g>
  ),
  beer: (
    <g transform="rotate(12,16,16)">
      {box(8, 5, 16, 23, black)}
      {box(9, 3, 14, 27, black)}
      {box(9, 6, 14, 21, '#a45224')}
      {box(9, 6, 11, 21, '#df8d2f')}
      {box(10, 6, 7, 21, '#ffc348')}
      {box(9, 11, 14, 11, '#efe0ac')}
      {box(19, 11, 4, 11, '#c09662')}
      {box(10, 11, 3, 11, white)}
      {box(9, 4, 14, 2, metal)}
      {box(10, 4, 9, 1, light)}
      {box(9, 27, 14, 2, metal)}
      {box(9, 27, 10, 1, light)}
      {dot(16, 16, 4, '#b54a28')}
      {path('M16 12l3 5h-2l-1 3-3-5h2z', white)}
      {box(11, 7, 2, 3, white)}
      {box(11, 23, 2, 3, white)}
    </g>
  ),
  inverter: (
    <g transform="rotate(-12,16,16)">
      {box(7, 6, 18, 23, black)}
      {box(9, 4, 14, 26, black)}
      {box(9, 2, 4, 5, steel)}
      {box(19, 2, 4, 5, steel)}
      {box(10, 2, 2, 3, light)}
      {box(20, 2, 2, 3, light)}
      {box(8, 7, 16, 21, '#54516d')}
      {box(8, 6, 14, 20, '#8b829f')}
      {box(9, 7, 12, 18, '#27263c')}
      {box(11, 9, 3, 2, '#ff636c')}
      {box(16, 9, 3, 2, '#79d5ff')}
      {path('M10 15h6v-3l5 4-5 4v-3h-6z', '#fc827e')}
      {path('M20 20h-6v-2l-4 3 4 3v-2h6z', '#76cdff')}
      {box(8, 8, 1, 16, light)}
    </g>
  ),
  saw: (
    <g transform="rotate(-35 16 16)">
      {box(1, 9, 30, 3, black)}
      {box(0, 10, 3, 12, black)}
      {box(28, 10, 4, 10, black)}
      {box(2, 9, 28, 2, metal)}
      {box(3, 9, 25, 1, light)}
      {box(1, 10, 2, 10, metal)}
      {box(29, 10, 2, 9, metal)}
      {box(2, 18, 29, 4, steel)}
      {box(2, 18, 29, 2, light)}
      {Array.from({ length: 9 }, (_, i) => (
        <path key={i} d={`M${i * 3 + 4} 21h2v2h-1v1h-1z`} fill={metal} />
      ))}
      {path('M0 13h9v9H6v3H0z', '#973f32')}
      {box(0, 13, 8, 6, '#df673c')}
      {box(0, 13, 7, 2, '#ffb762')}
      {box(2, 17, 3, 5, black)}
    </g>
  ),
  smoke: (
    <g transform="rotate(14,16,16)">
      {box(6, 9, 20, 20, black)}
      {box(8, 3, 16, 7, black)}
      {box(9, 4, 14, 7, '#e6d1a7')}
      {box(10, 5, 12, 5, '#765048')}
      {[9, 13, 17, 21].map((x, i) => (
        <g key={x}>
          {box(x, 5 - (i % 2) * 3, 3, 9, '#fff0c6')}
          {box(x, 5 - (i % 2) * 3, 3, 3, '#e4a35e')}
        </g>
      ))}
      {box(7, 10, 18, 18, '#bf5446')}
      {box(7, 10, 15, 17, '#ec6953')}
      {path('M7 11l8 6 7-6v15H7z', white)}
      {box(7, 24, 15, 2, '#e3b283')}
      {box(11, 19, 7, 1, '#8a524c')}
      {box(12, 21, 5, 1, '#8a524c')}
    </g>
  ),
  med: (
    <g transform="rotate(-16,16,16)">
      {box(9, 3, 14, 6, '#484e68')}
      {box(8, 4, 16, 4, metal)}
      {box(9, 4, 11, 3, white)}
      {box(7, 11, 18, 18, black)}
      {box(9, 8, 14, 22, black)}
      {box(8, 11, 16, 17, '#784451')}
      {box(10, 9, 12, 20, '#ac5743')}
      {box(9, 11, 9, 16, '#d57b49')}
      {box(8, 14, 16, 11, '#c4bda2')}
      {box(8, 14, 13, 11, '#f9efd7')}
      {box(13, 16, 4, 7, '#da4e52')}
      {box(11, 18, 8, 3, '#da4e52')}
      {box(10, 11, 2, 3, white)}
    </g>
  ),
  adrenaline: (
    <g transform="rotate(39,16,16)">
      {box(15, 1, 2, 29, metal)}
      {box(11, 1, 10, 3, steel)}
      {box(12, 1, 8, 2, light)}
      {box(10, 7, 12, 15, black)}
      {box(9, 6, 14, 3, metal)}
      {box(11, 9, 10, 12, '#b4f6dc')}
      {box(12, 11, 8, 10, '#298774')}
      {box(13, 11, 5, 10, '#62e2a2')}
      {box(13, 9, 2, 11, white)}
      {box(16, 13, 4, 1, steel)}
      {box(17, 16, 3, 1, steel)}
      {box(16, 19, 4, 1, steel)}
      {box(13, 22, 6, 3, steel)}
      {box(14, 22, 3, 2, light)}
      {box(15, 25, 1, 6, light)}
    </g>
  ),
  jammer: (
    <>
      {box(5, 2, 3, 14, black)}
      {box(6, 2, 1, 11, metal)}
      {box(24, 4, 3, 13, black)}
      {box(24, 4, 1, 10, metal)}
      {box(3, 11, 26, 17, black)}
      {box(4, 10, 24, 16, steel)}
      {box(4, 11, 22, 13, metal)}
      {box(5, 12, 20, 12, '#30364b')}
      {box(6, 13, 11, 8, '#584571')}
      {box(7, 14, 9, 6, '#8865b3')}
      {path('M7 17h2v-2h2v3h2v-2h3v2h-2v2h-4v-3H7z', '#e3b6ff')}
      {dot(21, 17, 3, '#8f3b4e')}
      {dot(21, 16, 2, '#ff7765')}
      {box(7, 22, 8, 1, '#818898')}
      {box(19, 21, 4, 1, '#e8cb88')}
      {box(5, 26, 4, 2, steel)}
      {box(23, 26, 4, 2, steel)}
    </>
  ),
  remote: (
    <g transform="rotate(24,16,16)">
      {box(9, 2, 14, 28, black)}
      {box(10, 1, 12, 30, black)}
      {box(10, 3, 12, 26, steel)}
      {box(10, 2, 10, 26, '#85879e')}
      {box(11, 3, 9, 24, '#383b50')}
      {box(12, 4, 4, 3, '#ff615d')}
      {box(17, 5, 2, 1, white)}
      {dot(15.5, 13, 5, '#adb0bb')}
      {dot(15.5, 13, 3, '#3a4155')}
      {dot(15.5, 13, 1.8, '#fbe2a1')}
      {box(12, 19, 3, 2, '#83c3f9')}
      {box(16, 19, 3, 2, '#ff7968')}
      {box(12, 22, 3, 3, metal)}
      {box(16, 22, 3, 3, metal)}
    </g>
  ),
}
export function Art({ item }: { item: Item }) {
  return (
    <svg aria-hidden="true" viewBox="-1 -1 34 34" className="art" shapeRendering="crispEdges">
      {art[item]}
    </svg>
  )
}
export function Shell({ kind, small = false }: { kind?: Kind; small?: boolean }) {
  const [a, b, c] =
    kind === 'live'
      ? ['#953944', '#f4666a', '#ffaca0']
      : kind === 'blank'
        ? ['#315a90', '#63abff', '#a6daff']
        : ['#47445c', '#68657f', '#9691ac']
  return (
    <svg
      className={small ? 'mini-shell' : 'shell'}
      aria-hidden="true"
      viewBox="0 0 24 40"
      shapeRendering="crispEdges"
    >
      {path('M4 1h16v2h2v27h1v8H1v-8h1V3h2z', '#16151f')}
      {box(3, 4, 18, 26, a)}
      {box(4, 2, 16, 3, c)}
      {box(4, 5, 14, 24, b)}
      {box(5, 5, 2, 22, c)}
      {box(16, 5, 2, 24, '#19132925')}
      {box(3, 28, 18, 2, '#14142a75')}
      {box(3, 30, 18, 6, '#af7845')}
      {box(4, 30, 13, 5, '#e4b96e')}
      {box(5, 30, 3, 5, '#ffedae')}
      {box(2, 36, 20, 2, '#edc47f')}
      {box(3, 36, 5, 2, '#fff4bc')}
      {!small &&
        !kind &&
        path('M9 10h7v2h2v5h-2v2h-2v2h-3v-4h2v-2h2v-2h-4v2H8v-3h1zm2 13h3v3h-3z', '#ebe7fb')}
    </svg>
  )
}
