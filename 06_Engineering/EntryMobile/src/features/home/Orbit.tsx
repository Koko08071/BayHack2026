import { useId } from 'react'

/** An isometric stud and its three lit faces. All screen sizes share one coordinate space. */
export function Brick({ color, className }: { color: 'lemon' | 'violet' | 'aqua'; className: string }) {
  const palette = {
    lemon: ['#fff7b5', '#ffd243', '#ffa820', '#ff8720'],
    violet: ['#f4e7ff', '#ba9afb', '#9374f9', '#6649da'],
    aqua: ['#defff7', '#6becc4', '#2ccdac', '#09a997'],
  }[color]
  const key = useId().replace(/:/g, '')
  return <svg viewBox="0 0 54 55" aria-hidden className={className}>
    <defs>
      <linearGradient id={key+'a'} x2="0.65" y2="1"><stop stopColor={palette[0]}/><stop offset="1" stopColor={palette[1]}/></linearGradient>
      <linearGradient id={key+'b'} x2="0.97" y2="0"><stop stopColor={palette[2]}/><stop offset=".28" stopColor={palette[1]}/><stop offset="1" stopColor={palette[3]}/></linearGradient>
    </defs>
    <path d="M3 18 27 5 51 18v22L27 53 3 40Z" fill={palette[2]} stroke={palette[2]} strokeLinejoin="round" strokeWidth="2"/>
    <path d="M3 18 27 31v22L3 40Z" fill={palette[1]} stroke={palette[1]} strokeLinejoin="round" strokeWidth="1.4"/>
    <path d="M27 31 51 18v22L27 53Z" fill={palette[3]} opacity=".32"/>
    <path d="M2.5 18 27 5 51.5 18 27 31.5Z" fill={'url(#'+key+'a)'} stroke={palette[0]} strokeLinejoin="round" strokeWidth="1"/>
    <ellipse cx="27" cy="18" rx="12" ry="6" fill={palette[3]} opacity=".37"/>
    <path d="M16 10v6a11 6 0 0 0 22 0v-6Z" fill={'url(#'+key+'b)'}/>
    <ellipse cx="27" cy="10" rx="11" ry="5.8" fill={'url(#'+key+'a)'} stroke={palette[0]}/>
  </svg>
}

export function Orbit({ plane }: { plane: boolean }) {
  return <span className="orbit" aria-hidden>
    <svg viewBox="0 0 360 260" className="orbits" fill="none">
      <g stroke="#fff" strokeWidth="1.1" transform="rotate(-18 180 135)">
        <ellipse cx="180" cy="135" rx="197" ry="69" opacity=".86"/>
        <ellipse cx="180" cy="135" rx="227" ry="88" opacity=".65" strokeDasharray="3 6"/>
        <circle cx="59" cy="189" r="3" fill="white"/><circle cx="284" cy="76" r="3" fill="white"/>
      </g>
      <g fill="white">
        <path d="M65 56Q67 68 77 69Q67 71 65 82Q63 71 53 69Q63 67 65 56"/>
        <path d="M311 177Q313 188 322 189Q313 191 311 201Q309 191 300 189Q309 187 311 177"/>
        <circle cx="245" cy="31" r="1.9"/><circle cx="44" cy="167" r="2.5"/><circle cx="321" cy="168" r="2.5"/>
      </g>
    </svg>
    <Brick className="orbit-one" color={plane ? 'lemon' : 'violet'} />
    <Brick className="orbit-two" color={plane ? 'aqua' : 'lemon'} />
  </span>
}
