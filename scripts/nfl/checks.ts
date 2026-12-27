import { parseSwings, type Swings } from '../../src/lib/swings.ts'
import { triggerOf, type Check, type Trigger } from '../../src/lib/checks.ts'

const { GITHUB_TOKEN: key, GITHUB_REPOSITORY: repository, GITHUB_EVENT_NAME: event, GITHUB_ACTOR: actor } = process.env
/** What started this run. */
export const startedBy = triggerOf(event, actor)

/** A branch of its own, so a check that finds nothing can still be shown without publishing the site. Holds one file and one commit. */
const BRANCH = 'bot-status'

async function github(method: string, path: string, body: object): Promise<Response> {
  return fetch(`https://api.github.com/repos/${repository}/git/${path}`, {
    method, signal: AbortSignal.timeout(20_000), body: JSON.stringify(body),
    headers: { Authorization: `Bearer ${key}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
  })
}
async function created(path: string, body: object): Promise<string> {
  const response = await github('POST', path, body)
  if (!response.ok) throw new Error(`The check couldn't be saved (${response.status}).`)
  return ((await response.json()) as { sha: string }).sha
}

const notes: { check?: Check; swings: Swings } = { swings: {} }

/** What an earlier run saved, so the charts carry on where it stopped. */
export async function loadSwings(): Promise<Swings> {
  if (!key || !repository) return {}
  const response = await fetch(`https://api.github.com/repos/${repository}/contents/swings.json?ref=${BRANCH}`, {
    signal: AbortSignal.timeout(20_000), headers: { Authorization: `Bearer ${key}`, Accept: 'application/vnd.github.raw+json' },
  }).catch(() => null)
  notes.swings = response?.ok ? parseSwings(await response.json()) : {}
  return notes.swings
}

/** The branch holds one commit, so everything on it is written each time. */
async function save() {
  if (!key || !repository) return
  const files = [...(notes.check ? [['check.json', notes.check] as const] : []), ['swings.json', notes.swings] as const]
  const tree = await created('trees', { tree: files.map(([path, content]) => ({ path, mode: '100644', type: 'blob', content: JSON.stringify(content) })) })
  const sha = await created('commits', { message: 'Notes from the ticket watcher', tree, parents: [] })
  const moved = await github('PATCH', `refs/heads/${BRANCH}`, { sha, force: true })
  if (!moved.ok) await created('refs', { ref: `refs/heads/${BRANCH}`, sha })
}

/** Tells the site when the bot last looked. */
export async function shareCheck(trigger: Trigger, now: number) {
  notes.check = { at: new Date(now).toISOString(), trigger }
  await save()
}
export async function shareSwings(swings: Swings) {
  notes.swings = swings
  await save()
}
