import { EXPORT_RESOURCES, type ExportResource, type ResourceCounts } from '../../types'
import styles from './dataDialogs.module.css'

const LABELS: Record<ExportResource, string> = {
  resumes: 'Resumes',
  applications: 'Applications',
  accomplishments: 'Accomplishments',
  notes: 'Notes',
  contacts: 'Contacts',
  communications: 'Communications',
  links: 'Links',
}

interface DataSummaryProps {
  caption: string
  columns: { label: string; counts: ResourceCounts }[]
}

/** Table of counts per resource, one column per thing counted. */
export function DataSummary({ caption, columns }: DataSummaryProps) {
  return (
    <table className={styles.summary}>
      <caption>{caption}</caption>
      <thead>
        <tr>
          <td />
          {columns.map((column) => (
            <th key={column.label} scope="col">
              {column.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {EXPORT_RESOURCES.map((resource) => (
          <tr key={resource}>
            <th scope="row">{LABELS[resource]}</th>
            {columns.map((column) => (
              <td key={column.label} className={column.counts[resource] ? undefined : styles.zero}>
                {column.counts[resource]}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
