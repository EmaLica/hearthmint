const words = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 2)

// "Sushi fabio" e "Sushi a Fabio" sono la stessa cosa
export function sameThing(a: string, b: string) {
  const [short, long] = [words(a), words(b)].sort((x, y) => x.length - y.length) as [string[], string[]]
  return short.length > 0 && short.every((w) => long.includes(w))
}
