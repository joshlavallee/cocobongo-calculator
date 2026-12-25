/** ESPN's own resizer: a few KB instead of a 500px original. `size` is in screen pixels, doubled for sharp displays. */
export function smallLogo(url: string, size: number): string {
  return `https://a.espncdn.com/combiner/i?img=${encodeURIComponent(new URL(url).pathname)}&w=${size * 2}&h=${size * 2}`
}
