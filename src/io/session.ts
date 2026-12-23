import { normalizeProject } from '../core/defaults'
import type { Project } from '../core/types'
import { APP_VERSION } from '../version'
import { fileStamp } from './stl'

/** A saved design: a small JSON file. Everything in it is clamped on the way in, so an old or damaged file can't break the app. */
export function serializeSession(project: Project): string {
  return JSON.stringify({ app: 'mud-box', version: APP_VERSION, project }, null, 2)
}

export function parseSession(text: string): Project {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error("That file can't be read: it isn't a Mud Box design.")
  }
  const s = raw as { app?: unknown; project?: unknown } | null
  if (!s || typeof s !== 'object' || s.app !== 'mud-box' || !s.project || typeof s.project !== 'object') throw new Error("That file isn't a Mud Box design.")
  return normalizeProject(s.project)
}

/** The design's name made safe for a file: letters, digits and dashes only. */
export function safeName(name: string): string {
  return name.normalize('NFKD').replace(/[^\w-]+/g, '-').replace(/_/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 40) || 'mould'
}

export const sessionFileName = (p: Project, date = new Date()) => `${safeName(p.name)}_${fileStamp(date)}.mudbox`
