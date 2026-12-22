import { describe, expect, it } from 'vitest'
import { sameThing } from './similar.ts'

describe('sameThing', () => {
  it('ignores case, accents and small words', () => {
    expect(sameThing('Sushi fabio', 'Sushi a Fabio')).toBe(true)
    expect(sameThing('airbnb', 'Rata Airbnb')).toBe(true)
    expect(sameThing('Universita', 'università')).toBe(true)
  })

  it('keeps different things apart', () => {
    expect(sameThing('Rata moto', 'Rata airbnb')).toBe(false)
    expect(sameThing('', 'Rata airbnb')).toBe(false)
    expect(sameThing('a', 'Sushi a Fabio')).toBe(false)
  })
})
