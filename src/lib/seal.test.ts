import { describe, expect, it } from 'vitest'
import { openStake, sealStake } from '../../scripts/nfl/seal.ts'

describe('sealed wagers', () => {
  it('opens only with the same token and for the same ticket', () => {
    const sealed = sealStake(12.5, 'discord-1', 'token')
    expect(openStake(sealed, 'discord-1', 'token')).toBe(12.5)
    expect(openStake(sealed, 'discord-1', 'other')).toBeNull()
    expect(openStake(sealed, 'discord-2', 'token')).toBeNull()
    expect(openStake('nonsense', 'discord-1', 'token')).toBeNull()
  })
  it('gives nothing away: not the amount, its size, or that two are equal', () => {
    const [small, same, large] = [sealStake(5, 'a', 'token'), sealStake(5, 'a', 'token'), sealStake(1250, 'a', 'token')]
    expect(small).not.toBe(same)
    expect(small).toHaveLength(large!.length)
  })
})
