import { describe, expect, it } from 'vitest'
import { scriptIn, shouldReload } from './newVersion.ts'

const page = (name: string) => `<script>theme()</script><script type="module" crossorigin src="./assets/${name}.js"></script>`

describe('new versions', () => {
  it('finds the script a page runs', () => {
    expect(scriptIn(page('index-Ab_1-2'))).toBe('index-Ab_1-2.js')
    expect(scriptIn('<h1>Site not found</h1>')).toBeNull()
  })
  it('reloads once for a newer version, and never without one', () => {
    expect(shouldReload('index-a.js', 'index-b.js', null)).toBe(true)
    expect(shouldReload('index-a.js', 'index-a.js', null)).toBe(false)
    expect(shouldReload('index-a.js', null, null)).toBe(false)
    // The reload got the old one again, so another would only go round in circles.
    expect(shouldReload('index-a.js', 'index-b.js', 'index-b.js')).toBe(false)
  })
})
