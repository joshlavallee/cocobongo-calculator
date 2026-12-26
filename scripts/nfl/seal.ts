import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto'

/* The site's files are public, so a wager is only ever saved encrypted. Opening one takes the bot's token. */

const keyFrom = (secret: string) => Buffer.from(hkdfSync('sha256', secret, '', 'coco-bongo wager', 32))
/** Every wager is padded to this, so the length doesn't give away its size. */
const LENGTH = 16

/** Tied to its ticket, so it can't be moved to another. */
export function sealStake(stake: number, ticketId: string, secret: string): string {
  const start = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', keyFrom(secret), start).setAAD(Buffer.from(ticketId))
  return Buffer.concat([start, cipher.update(stake.toFixed(2).padStart(LENGTH)), cipher.final(), cipher.getAuthTag()]).toString('base64url')
}

/** Null when it was sealed with another token, or belongs to another ticket. */
export function openStake(sealed: string, ticketId: string, secret: string): number | null {
  try {
    const bytes = Buffer.from(sealed, 'base64url')
    const decipher = createDecipheriv('aes-256-gcm', keyFrom(secret), bytes.subarray(0, 12)).setAAD(Buffer.from(ticketId)).setAuthTag(bytes.subarray(-16))
    return Number(Buffer.concat([decipher.update(bytes.subarray(12, -16)), decipher.final()]).toString())
  } catch { return null }
}
