// QR in modalità byte, correzione L, versioni 1-6: bastano per un link otpauth (134 caratteri)
const DATA = [19, 34, 55, 80, 108, 136]
const ECC = [7, 10, 15, 20, 26, 18]
const BLOCKS = [1, 1, 1, 1, 1, 2]

const exp = new Uint8Array(255)
const log = new Uint8Array(256)
for (let i = 0, x = 1; i < 255; i++) {
  exp[i] = x
  log[x] = i
  x = (x << 1) ^ (x & 128 ? 0x11d : 0)
}
const mul = (a: number, b: number) => (a && b ? exp[(log[a]! + log[b]!) % 255]! : 0)

function correction(data: number[], length: number) {
  let generator = [1]
  for (let i = 0; i < length; i++) {
    const next = [...generator, 0]
    generator.forEach((g, j) => (next[j + 1]! ^= mul(g, exp[i]!)))
    generator = next
  }
  const rest = [...data, ...new Array<number>(length).fill(0)]
  for (let i = 0; i < data.length; i++) {
    const lead = rest[i]!
    generator.forEach((g, j) => (rest[i + j]! ^= mul(g, lead)))
  }
  return rest.slice(data.length)
}

function codewords(bytes: Uint8Array, v: number) {
  const size = DATA[v]!
  const bits = ['0100', bytes.length.toString(2).padStart(8, '0'), ...[...bytes].map((b) => b.toString(2).padStart(8, '0')), '0000'].join('')
  const data = (bits.match(/.{1,8}/g) ?? []).map((b) => parseInt(b.padEnd(8, '0'), 2)).slice(0, size)
  for (let pad = 0xec; data.length < size; pad ^= 0xec ^ 0x11) data.push(pad)

  const each = size / BLOCKS[v]!
  const blocks = Array.from({ length: BLOCKS[v]! }, (_, i) => data.slice(i * each, (i + 1) * each))
  const checks = blocks.map((b) => correction(b, ECC[v]!))
  const weave = (rows: number[][]) => rows[0]!.flatMap((_, i) => rows.map((r) => r[i]!))
  return [...weave(blocks), ...weave(checks)]
}

export function qr(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text)
  const v = DATA.findIndex((size) => bytes.length <= size - 2)
  if (v < 0) throw new Error('text too long')
  const n = 21 + v * 4
  const grid = Array.from({ length: n }, () => new Array<boolean | null>(n).fill(null))
  const set = (r: number, c: number, on: boolean) => {
    if (r >= 0 && c >= 0 && r < n && c < n) grid[r]![c] = on
  }

  for (const [r, c] of [[3, 3], [3, n - 4], [n - 4, 3]] as const) {
    for (let i = -4; i <= 4; i++) {
      for (let j = -4; j <= 4; j++) {
        const ring = Math.max(Math.abs(i), Math.abs(j))
        set(r + i, c + j, ring !== 2 && ring !== 4)
      }
    }
  }
  if (v > 0) {
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) set(n - 7 + i, n - 7 + j, Math.max(Math.abs(i), Math.abs(j)) !== 1)
  }
  for (let i = 8; i < n - 8; i++) {
    set(6, i, i % 2 === 0)
    set(i, 6, i % 2 === 0)
  }

  // formato fisso: correzione L, maschera 0
  const format = [...'111011111000100'].map((b) => b === '1')
  format.forEach((on, i) => {
    if (i < 8) set(8, i < 6 ? i : i + 1, on)
    else set(i === 8 ? 7 : 14 - i, 8, on)
    if (i < 7) set(n - 1 - i, 8, on)
    else set(8, n - 15 + i, on)
  })
  set(n - 8, 8, true)

  const bits = codewords(bytes, v).flatMap((b) => [...b.toString(2).padStart(8, '0')].map((x) => x === '1'))
  let k = 0
  let up = true
  for (let c = n - 1; c > 0; c -= 2) {
    if (c === 6) c--
    for (let i = 0; i < n; i++) {
      const r = up ? n - 1 - i : i
      for (const col of [c, c - 1]) {
        if (grid[r]![col] === null) grid[r]![col] = (bits[k++] ?? false) !== ((r + col) % 2 === 0)
      }
    }
    up = !up
  }
  return grid as boolean[][]
}
