import { EXPORT_RESOURCES, type ExportResource, type ResourceCounts } from '../types'

/** Largest file the server takes; mirrors MAX_IMPORT_BODY_BYTES in backend config.py. */
export const MAX_IMPORT_BYTES = 4 * 1024 * 1024

export interface ExportSummary {
  exportedAt: string | null
  counts: ResourceCounts
}

export function totalOf(counts: ResourceCounts): number {
  return EXPORT_RESOURCES.reduce((sum, resource) => sum + counts[resource], 0)
}

/** Same counting for every resource, e.g. one column of the import preview. */
export function countEach(count: (resource: ExportResource) => number): ResourceCounts {
  return Object.fromEntries(EXPORT_RESOURCES.map((r) => [r, count(r)])) as ResourceCounts
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

/** Count what an export file holds. Throws a message for the user if it is not one. */
export function summarizeExport(json: string): ExportSummary {
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch {
    throw new Error('That file is not valid JSON.')
  }
  if (!isObject(data) || typeof data.schema_version !== 'number') {
    if (isObject(data) && ('basics' in data || 'work' in data)) {
      throw new Error(
        'That looks like a JSON Resume. Import it from the Resumes page instead.'
      )
    }
    throw new Error('That is not a pktx export. Choose a file made with Export my data.')
  }
  const file = data
  if (EXPORT_RESOURCES.some((resource) => !Array.isArray(file[resource]))) {
    throw new Error('That pktx export is incomplete. Try exporting it again.')
  }
  return {
    exportedAt: typeof file.exported_at === 'string' ? file.exported_at : null,
    counts: countEach((resource) => (file[resource] as unknown[]).length),
  }
}
