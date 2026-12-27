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

/** Tells the site when the bot last looked. */
export async function shareCheck(trigger: Trigger, now: number) {
  if (!key || !repository) return
  const content = JSON.stringify({ at: new Date(now).toISOString(), trigger } satisfies Check)
  const tree = await created('trees', { tree: [{ path: 'check.json', mode: '100644', type: 'blob', content }] })
  const sha = await created('commits', { message: 'Last check for tickets', tree, parents: [] })
  const moved = await github('PATCH', `refs/heads/${BRANCH}`, { sha, force: true })
  if (!moved.ok) await created('refs', { ref: `refs/heads/${BRANCH}`, sha })
}
