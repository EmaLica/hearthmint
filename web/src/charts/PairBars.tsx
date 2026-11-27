import { useState } from 'react'
import { linearScale, niceTicks } from './scale.ts'
import { useWidth } from './useSize.ts'
import s from './charts.module.css'

type Row = { label: string; a: number; b: number }

export function PairBars({
  data,
  height = 200,
  labels,
  format,
  formatAxis = format,
  ariaLabel,
}: {
  data: Row[]
  height?: number
  labels: [string, string]
  format: (v: number) => string
  formatAxis?: (v: number) => string
  ariaLabel: string
}) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const pad = { top: 12, right: 8, bottom: 24, left: 8 }
  const hi = Math.max(1, ...data.flatMap((d) => [d.a, d.b]))
  const ticks = niceTicks(0, hi, 3)
  const y = linearScale([0, ticks.at(-1)!], [height - pad.bottom, pad.top])
  const slot = (width - pad.left - pad.right) / Math.max(data.length, 1)
  const bar = Math.max(3, Math.min(14, (slot - 10) / 2))
  const base = y(0)

  const rect = (cx: number, v: number, cls: string) => {
    const top = y(v)
    const h = Math.max(base - top, v > 0 ? 2 : 0)
    const r = Math.min(4, bar / 2, h)
    return (
      <path
        className={cls}
        d={`M${cx},${base}V${base - h + r}q0,-${r} ${r},-${r}h${bar - 2 * r}q${r},0 ${r},${r}V${base}Z`}
      />
    )
  }

  const h = hover !== null ? data[hover] : null

  return (
    <div className={s.block}>
      <div className={s.legend}>
        <span>
          <i style={{ background: 'var(--chart-in)' }} />
          {labels[0]}
        </span>
        <span>
          <i style={{ background: 'var(--chart-out)' }} />
          {labels[1]}
        </span>
      </div>
      <div ref={ref} className={s.wrap} style={{ height }}>
        {width > 0 ? (
          <svg width={width} height={height} role="img" aria-label={ariaLabel} className={s.svg}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} className={s.grid} />
                <text x={width - pad.right} y={y(t) - 4} className={s.axis} textAnchor="end">
                  {formatAxis(t)}
                </text>
              </g>
            ))}
            {data.map((d, i) => {
              const cx = pad.left + slot * i + slot / 2
              return (
                <g
                  key={d.label}
                  onPointerEnter={() => setHover(i)}
                  onPointerLeave={() => setHover(null)}
                  opacity={hover === null || hover === i ? 1 : 0.45}
                >
                  <rect x={cx - slot / 2} y={pad.top} width={slot} height={height - pad.top} fill="transparent" />
                  {rect(cx - bar - 1, d.a, s.barIn!)}
                  {rect(cx + 1, d.b, s.barOut!)}
                  {i % Math.ceil(data.length / 6) === 0 || i === data.length - 1 ? (
                    <text x={cx} y={height - 6} className={s.axis} textAnchor="middle">
                      {d.label}
                    </text>
                  ) : null}
                </g>
              )
            })}
          </svg>
        ) : null}
        {h && hover !== null ? (
          <div
            className={s.tip}
            style={{ left: Math.min(Math.max(pad.left + slot * hover + slot / 2, 80), width - 80), top: 0 }}
            role="status"
          >
            <span>{h.label}</span>
            <strong className="num">
              {labels[0]} {format(h.a)}
            </strong>
            <strong className="num">
              {labels[1]} {format(h.b)}
            </strong>
          </div>
        ) : null}
      </div>
    </div>
  )
}
