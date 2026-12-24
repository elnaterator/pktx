/** Resource lists of a pktx export file, in display order. */
export const EXPORT_RESOURCES = [
  'resumes',
  'applications',
  'accomplishments',
  'notes',
  'contacts',
  'communications',
  'links',
] as const

export type ExportResource = (typeof EXPORT_RESOURCES)[number]
export type ResourceCounts = Record<ExportResource, number>

export type ImportMode = 'merge' | 'overwrite'

export interface MergeCounts {
  new: number
  identical: number
  different: number
}

/** POST /api/import/preview: what the account holds and what a merge would do. */
export interface ImportPreview {
  current: ResourceCounts
  merge: Record<ExportResource, MergeCounts>
}

/** POST /api/import */
export interface ImportResult {
  mode: ImportMode
  added: ResourceCounts
  skipped: ResourceCounts
  deleted: ResourceCounts
  default_resume_id: number | null
}
