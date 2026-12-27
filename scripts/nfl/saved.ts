import { readFile } from 'node:fs/promises'
import { unpackNfl, type NflData, type NflFile, type OlderFile } from '../../src/lib/model/nflFile.ts'

const read = async (name: string): Promise<unknown> => JSON.parse(await readFile(new URL(`../../public/data/${name}.json`, import.meta.url), 'utf8'))

/** The player history written by update-data.ts, with the older games the site only loads when needed. */
export const loadSavedHistory = async (): Promise<NflData> => unpackNfl(await read('nfl') as NflFile, await read('nfl-older') as OlderFile)
