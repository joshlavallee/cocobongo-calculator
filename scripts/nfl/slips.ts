import path from 'node:path'
import sharp from 'sharp'
import { createWorker, type Worker } from 'tesseract.js'
import { fetchWeek } from '../../src/api/espn.ts'
import type { NflData } from '../../src/lib/model/nflFile.ts'
import { weekFromNumber } from '../../src/lib/season.ts'
import { needsSchedule, type PlannedTicket } from '../../src/lib/slipTicket.ts'
import type { Game } from '../../src/types.ts'

const TARGET_WIDTH = 1500
let worker: Worker | undefined

export async function textInPicture(picture: Buffer): Promise<string> {
  const { width } = await sharp(picture).metadata()
  const { channels } = await sharp(picture).greyscale().stats()
  // Text reads best as large, dark letters on a light background.
  const prepared = sharp(picture).flatten().greyscale().resize({ width: Math.max(width, TARGET_WIDTH) })
  worker ??= await createWorker('eng', 1, { langPath: path.resolve(import.meta.dirname, '../ocr'), cacheMethod: 'none' })
  const { data } = await worker.recognize(await (channels[0]!.mean < 128 ? prepared.negate() : prepared).png().toBuffer())
  return data.text
}

export const closeReader = () => worker?.terminate()

const schedules = new Map<string, Promise<Game[]>>()

/** Undefined when the ticket can be built without it. */
export async function scheduleFor(plan: PlannedTicket, data: NflData): Promise<Game[] | undefined> {
  if (!needsSchedule(plan, data)) return undefined
  const key = `${plan.season}|${plan.week}`
  if (!schedules.has(key)) schedules.set(key, fetchWeek(weekFromNumber(plan.season, plan.week)))
  return schedules.get(key)
}
