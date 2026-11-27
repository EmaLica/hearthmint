import { useId, useState } from 'react'
import { linearScale, niceTicks } from './scale.ts'
import { useWidth } from './useSize.ts'
import s from './charts.module.css'

type Point = { label: string; value: number }

export function AreaChart({
  data,
  height = 180,
  format,
  formatAxis = format,
  ariaLabel,
}: {
  data: Point[]
  height?: number
  format: (v: number) => string
  formatAxis?: (v: number) => string
  ariaLabel: string
}) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const gradient = useId()
  const pad = { top: 12, right: 8, bottom: 24, left: 8 }

  const values = data.map((d) => d.value)
  const lo = Math.min(0, ...values)
  const hi = Math.max(...values, 1)
  const ticks = niceTicks(lo, hi, 3)
  const yMax = ticks.at(-1)!
  const yMin = ticks[0]!

  const x = linearScale([0, Math.max(data.length - 1, 1)], [pad.left, width - pad.right])
  const y = linearScale([yMin, yMax], [height - pad.bottom, pad.top])

  const line = data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.value).toFixed(1)}`).join('')
  const area = `${line}L${x(data.length - 1)},${y(yMin)}L${x(0)},${y(yMin)}Z`

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    const rel = e.clientX - rect.left
    const step = (width - pad.left - pad.right) / Math.max(data.length - 1, 1)
    setHover(Math.max(0, Math.min(data.length - 1, Math.round((rel - pad.left) / step))))
  }

  const h = hover !== null ? data[hover] : null

  return (
    <div ref={ref} className={s.wrap} style={{ height }}>
      {width > 0 && data.length > 0 ? (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={ariaLabel}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
          className={s.svg}
        >
          <defs>
            <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-line)" stopOpacity="0.22" />
              <stop offset="100%" stopColor="var(--chart-line)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} className={s.grid} />
              <text x={width - pad.right} y={y(t) - 4} className={s.axis} textAnchor="end">
                {formatAxis(t)}
              </text>
            </g>
          ))}
          <path d={area} fill={`url(#${gradient})`} className={s.areaFill} />
          <path d={line} className={s.line} />
          {data.map((d, i) =>
            i % Math.ceil(data.length / 6) === 0 || i === data.length - 1 ? (
              <text key={d.label} x={x(i)} y={height - 6} className={s.axis} textAnchor="middle">
                {d.label}
              </text>
            ) : null,
          )}
          {h && hover !== null ? (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={pad.top} y2={height - pad.bottom} className={s.crosshair} />
              <circle cx={x(hover)} cy={y(h.value)} r={5} className={s.dot} />
            </g>
          ) : null}
        </svg>
      ) : null}
      {h && hover !== null ? (
        <div
          className={s.tip}
          style={{ left: Math.min(Math.max(x(hover), 60), width - 60), top: 0 }}
          role="status"
        >
          <span>{h.label}</span>
          <strong className="num">{format(h.value)}</strong>
        </div>
      ) : null}
    </div>
  )
}
