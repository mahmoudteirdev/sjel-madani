import { describe, expect, it } from 'vitest'
import { can } from './accounts'
import { maskId } from './entry'

describe('roles', () => {
  it('follow the design grid', () => {
    expect(['household', 'employees', 'bulk', 'admin'].map(p => (['clerk', 'hr', 'admin'] as const).map(r => can(r, p as never))))
      .toEqual([[true, false, true], [false, true, true], [false, true, true], [false, false, true]])
    expect(can(undefined, 'household')).toBe(false)
  })
})

describe('maskId', () => {
  it('keeps only the last three digits, with or without spaces', () => {
    expect(maskId('401237958')).toBe('••• ••• 958')
    expect(maskId('401 237 958')).toBe('••• ••• 958')
  })
})
