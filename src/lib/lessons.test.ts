import { describe, expect, it } from 'vitest'
import { EXAMPLE_PROPS } from './exampleProps.ts'
import { chanceAt } from './model/candidates.ts'
import { chanceOfReaching } from './model/projection.ts'
import { LESSONS } from './lessons.ts'

describe('Playbook heat map', () => {
  it('still shows the percentages its lesson quotes after the model is refitted', () => {
    const [star, backup] = EXAMPLE_PROPS as [typeof EXAMPLE_PROPS[number], typeof EXAMPLE_PROPS[number]]
    const percent = (chance: number) => `${Math.round(chance * 100)}%`
    expect(LESSONS.heat.takeaway).toContain(`30+ is a ${percent(chanceAt(backup, 30))} chance`)
    expect(LESSONS.heat.takeaway).toContain(`it would be ${percent(chanceOfReaching(backup.fit, backup.average * backup.fit.scale, 30))}`)
    expect(chanceAt(star, 50)).toBeGreaterThan(0.65)
  })
})
