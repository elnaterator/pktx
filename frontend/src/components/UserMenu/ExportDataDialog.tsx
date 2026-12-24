import { useId } from 'react'
import { useDataExport } from '../../hooks/queries'
import { saveBlob } from '../../services/api'
import { totalOf } from '../../utils/dataExport'
import { Button } from '../Button'
import { LoadingSpinner } from '../LoadingSpinner'
import { Modal } from '../Modal'
import { useToast } from '../toast'
import { DataSummary } from './DataSummary'
import styles from './dataDialogs.module.css'

/** Explains the export and shows what is in it before anything is saved. */
export function ExportDataDialog({ onClose }: { onClose: () => void }) {
  const headingId = useId()
  const toast = useToast()
  const { data, error, isFetching, refetch } = useDataExport()
  const empty = data !== undefined && totalOf(data.summary.counts) === 0

  const download = () => {
    if (!data) return
    saveBlob(data.file.blob, data.file.filename)
    toast.success('Export downloaded')
    onClose()
  }

  return (
    <Modal labelledBy={headingId} onClose={onClose} className={styles.dialog}>
      <h2 id={headingId} className={styles.heading}>
        Export my data
      </h2>
      <p className={styles.text}>
        Download everything you keep in pktx as one JSON file. Use it as a backup, or to move to
        another pktx account with Import my data.
      </p>
      {isFetching && <LoadingSpinner />}
      {!isFetching && error && (
        <div role="alert" className={styles.error}>
          <p>{error.message}</p>
          <Button size="sm" onClick={() => void refetch()}>
            Try again
          </Button>
        </div>
      )}
      {empty && <p className={styles.text}>There is nothing to export yet.</p>}
      {data && !empty && (
        <DataSummary
          caption="What the file will contain"
          columns={[{ label: 'Items', counts: data.summary.counts }]}
        />
      )}
      <ul className={styles.notes}>
        <li>The file is private and not encrypted. Keep it somewhere safe.</li>
        <li>For a formatted resume, use Download PDF on the resume page.</li>
      </ul>
      <div className={styles.actions}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={download} disabled={!data || empty}>
          Download export
        </Button>
      </div>
    </Modal>
  )
}
