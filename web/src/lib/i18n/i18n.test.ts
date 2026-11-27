import { describe, expect, it } from 'vitest'
import { translate } from './index.ts'

describe('i18n', () => {
  it('has both languages', () => {
    const it_ = translate('it', 'onboarding.title')
    const en = translate('en', 'onboarding.title')
    expect(it_).toBeTruthy()
    expect(en).toBeTruthy()
    expect(it_).not.toBe(en)
  })

  it('fills in variables', () => {
    expect(translate('it', 'invite.title', { household: 'Casa Rossi' })).toContain('Casa Rossi')
  })
})
