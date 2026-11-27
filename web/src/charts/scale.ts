export function linearScale(domain: [number, number], range: [number, number]) {
  const [d0, d1] = domain
  const [r0, r1] = range
  const span = d1 - d0 || 1
  return (v: number) => r0 + ((v - d0) / span) * (r1 - r0)
}

export function niceTicks(min: number, max: number, count: number): number[] {
  if (min === max) return [min]
  const raw = (max - min) / count
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!
  const start = Math.floor(min / step) * step
  const ticks: number[] = []
  for (let v = start; v < max + step; v += step) ticks.push(Math.round(v * 1e6) / 1e6)
  return ticks
}
