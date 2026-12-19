import type { Zone } from '../../domain/types'
import './station.css'

const ZONES: Array<{ id: Exclude<Zone, 'center'>; x: number; y: number; label: string }> = [
  { id: 'A', x: 30, y: 42, label: 'A' },
  { id: 'B', x: 30, y: 112, label: 'B' },
  { id: 'C', x: 234, y: 42, label: 'C' },
  { id: 'D', x: 234, y: 112, label: 'D' },
]

const TRAY_W = 76
const TRAY_H = 58

/**
 * 台面俯视图：四片浅盘 + 中央哑光垫。
 * 与硬件一致——软件点亮哪一片盘，硬件上那一片就亮。
 */
export function StationMap({
  active,
  pieceCount = {},
  caption,
}: {
  active: Zone | null
  pieceCount?: Partial<Record<Zone, number>>
  caption?: string
}) {
  return (
    <figure className="st-map">
      <svg viewBox="0 0 340 212" role="img" aria-label="台面俯视图：四片取件盘与中央拼搭垫">
        <defs>
          <linearGradient id="st-on" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="rgba(255,184,107,0.34)" />
            <stop offset="1" stopColor="rgba(255,184,107,0.12)" />
          </linearGradient>
          <filter id="st-glow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="5" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* 底座 */}
        <rect x="6" y="6" width="328" height="200" rx="26" fill="#151518" stroke="rgba(255,255,255,0.09)" />
        <rect x="16" y="16" width="308" height="180" rx="20" fill="#0e0e11" stroke="rgba(255,255,255,0.05)" />

        {/* 中央哑光拼搭垫 */}
        <rect
          x="118"
          y="40"
          width="104"
          height="132"
          rx="14"
          fill="#08080a"
          stroke={active === 'center' ? 'rgba(255,184,107,0.7)' : 'rgba(255,255,255,0.07)'}
          strokeWidth={active === 'center' ? 1.6 : 1}
          filter={active === 'center' ? 'url(#st-glow)' : undefined}
        />
        <text x="170" y="104" textAnchor="middle" fontSize="9" fill="rgba(255,255,255,0.26)" letterSpacing="1.4">
          拼搭垫
        </text>
        <text x="170" y="120" textAnchor="middle" fontSize="7.5" fill="rgba(255,255,255,0.16)" letterSpacing="1">
          俯拍范围
        </text>

        {/* 四个取件盘 */}
        {ZONES.map((zone) => {
          const on = active === zone.id
          const count = pieceCount[zone.id]
          return (
            <g key={zone.id}>
              <rect
                x={zone.x}
                y={zone.y}
                width={TRAY_W}
                height={TRAY_H}
                rx="10"
                fill={on ? 'url(#st-on)' : 'rgba(255,255,255,0.035)'}
                stroke={on ? 'rgba(255,184,107,0.85)' : 'rgba(255,255,255,0.1)'}
                strokeWidth={on ? 1.6 : 1}
                filter={on ? 'url(#st-glow)' : undefined}
              />
              {/* 盘里的零件示意 */}
              <rect x={zone.x + 12} y={zone.y + 16} width="20" height="12" rx="3" fill={on ? 'rgba(255,214,170,0.6)' : 'rgba(255,255,255,0.14)'} />
              <rect x={zone.x + 38} y={zone.y + 14} width="12" height="16" rx="3" fill={on ? 'rgba(255,214,170,0.45)' : 'rgba(255,255,255,0.1)'} />
              <rect x={zone.x + 20} y={zone.y + 34} width="26" height="11" rx="3" fill={on ? 'rgba(255,214,170,0.38)' : 'rgba(255,255,255,0.08)'} />
              <text x={zone.x + 8} y={zone.y + 12} fontSize="8" fill={on ? 'rgba(255,214,170,0.95)' : 'rgba(255,255,255,0.3)'} letterSpacing="0.5">
                {zone.label}
              </text>
              {typeof count === 'number' ? (
                <text x={zone.x + TRAY_W - 8} y={zone.y + 12} textAnchor="end" fontSize="7.5" fill={on ? 'rgba(255,214,170,0.8)' : 'rgba(255,255,255,0.22)'}>
                  {count} 件
                </text>
              ) : null}
            </g>
          )
        })}

        {/* 俯拍支架 */}
        <path d="M170 6 V18" stroke="rgba(255,255,255,0.12)" strokeWidth="2" />
        <circle cx="170" cy="22" r="4.5" fill="#1d1d22" stroke="rgba(255,255,255,0.18)" />
        <circle cx="170" cy="22" r="1.6" fill="rgba(120,200,255,0.7)" />
      </svg>
      {caption ? <figcaption className="st-map__cap">{caption}</figcaption> : null}
    </figure>
  )
}