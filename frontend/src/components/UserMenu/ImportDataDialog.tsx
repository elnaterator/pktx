import { useId, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useImportData, useImportPreview, type ImportFile } from '../../hooks/queries'
import { fetchDataExport, saveBlob } from '../../services/api'
import { ApiClientError, type ImportMode } from '../../types'
import {
  countEach,
  MAX_IMPORT_BYTES,
  summarizeExport,
  totalOf,
  type ExportSummary,
} from '../../utils/dataExport'
import { formatDate } from '../../utils/formatDate'
import { Button } from '../Button'
import { ConfirmDialog } from '../ConfirmDialog'
import { LoadingSpinner } from '../LoadingSpinner'
import { Modal } from '../Modal'
import { useToast } from '../toast'
import { DataSummary } from './DataSummary'
import styles from './dataDialogs.module.css'

interface PickedFile extends ImportFile {
  name: string
  summary: ExportSummary
}

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong. Please try again.'

/** A rejected file changed nothing; after a lost connection we cannot know. */
function importErrorText(error: Error): string {
  const rejected = error instanceof ApiClientError && error.status >= 400 && error.status < 500
  return rejected
    ? `${error.message.replace(/\.$/, '')}. Nothing was changed.`
    : `${error.message} Check your data before you try again: the import may have finished.`
}

const items = (n: number) => `${n} ${n === 1 ? 'item' : 'items'}`

async function readExport(file: File): Promise<Omit<PickedFile, 'key'>> {
  if (file.size > MAX_IMPORT_BYTES) {
    throw new Error(`That file is too large. The limit is ${MAX_IMPORT_BYTES / 1024 / 1024} MB.`)
  }
  const json = await file.text()
  const summary = summarizeExport(json)
  if (totalOf(summary.counts) === 0) {
    throw new Error('That export is empty, so there is nothing to import.')
  }
  return { name: file.name, json, summary }
}

/**
 * Restore an export file: pick it, see what is in it and how it compares with
 * the account, then merge it in or overwrite everything (after a confirm).
 */
export function ImportDataDialog({ onClose }: { onClose: () => void }) {
  const id = useId()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const toast = useToast()
  const inputRef = useRef<HTMLInputElement>(null)
  const picks = useRef(0)
  const [file, setFile] = useState<PickedFile | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [mode, setMode] = useState<ImportMode>('merge')
  const [confirming, setConfirming] = useState(false)
  const [backup, setBackup] = useState<{ busy: boolean; error?: string }>({ busy: false })
  const preview = useImportPreview(file)
  const importing = useImportData()
  const busy = importing.isPending

  const pick = async (picked: File | undefined) => {
    if (!picked) return
    const key = ++picks.current
    importing.reset()
    setFile(null)
    setFileError(null)
    try {
      const read = await readExport(picked)
      if (key === picks.current) setFile({ key, ...read })
    } catch (error) {
      if (key === picks.current) setFileError(messageOf(error))
    }
  }

  const downloadBackup = async () => {
    setBackup({ busy: true })
    try {
      const { blob, filename } = await fetchDataExport()
      saveBlob(blob, filename)
      setBackup({ busy: false })
    } catch (error) {
      setBackup({ busy: false, error: messageOf(error) })
    }
  }

  const runImport = () => {
    if (!file) return
    // Overwriting deletes whatever the current page may be showing.
    const leaving = mode === 'overwrite' && pathname !== '/'
    importing.mutate(
      { json: file.json, mode, leaving },
      {
        onSuccess: ({ added, skipped }) => {
          const here = totalOf(skipped)
          toast.success(
            `Imported ${items(totalOf(added))}${here ? `, skipped ${here} already here` : ''}`
          )
          if (leaving) navigate('/')
          onClose()
        },
        onError: () => setConfirming(false),
      }
    )
  }

  const data = file ? preview.data : undefined
  const merged = data && {
    new: countEach((r) => data.merge[r].new),
    identical: countEach((r) => data.merge[r].identical),
    different: countEach((r) => data.merge[r].different),
  }
  const differing = merged ? totalOf(merged.different) : 0
  const allHere = merged !== undefined && totalOf(merged.new) + differing === 0
  const overwrite = mode === 'overwrite'

  if (confirming && file && data) {
    return (
      <ConfirmDialog
        message={
          `Overwrite all your data? This deletes the ${items(totalOf(data.current))} you have now ` +
          `and loads ${items(totalOf(file.summary.counts))} from ${file.name}. This cannot be undone.`
        }
        confirmLabel={busy ? 'Overwriting…' : 'Overwrite my data'}
        busy={busy}
        onConfirm={runImport}
        onCancel={() => !busy && setConfirming(false)}
      />
    )
  }

  const inFile = file && { label: 'In file', counts: file.summary.counts }

  return (
    <>
      {/* Outside the modal: it would take the initial focus, which a hidden input cannot hold. */}
    <input
      ref={inputRef}
      type="file"
      hidden
      accept="application/json,.json"
      aria-label="pktx export file"
      onChange={(event) => {
        void pick(event.target.files?.[0])
        // Lets the same file be picked again after it was edited.
        event.target.value = ''
      }}
    />
      <Modal
        labelledBy={`${id}-heading`}
        onClose={() => !busy && onClose()}
        className={styles.dialog}
      >
        <h2 id={`${id}-heading`} className={styles.heading}>
          Import my data
        </h2>
        <p className={styles.text}>
          Restore a file made with Export my data. You will see what is in it before anything is
          saved.
        </p>

        <div className={styles.file}>
          <Button onClick={() => inputRef.current?.click()} disabled={busy}>
            {file ? 'Choose another file' : 'Choose file'}
          </Button>
          {file && (
            <span className={styles.fileName}>
              {file.name}
              {file.summary.exportedAt && ` · exported ${formatDate(file.summary.exportedAt)}`}
            </span>
          )}
        </div>
        {fileError && (
          <p role="alert" className={styles.error}>
            {fileError}
          </p>
        )}

        {inFile && (
          <DataSummary
            caption={overwrite ? 'What overwriting will do' : 'What merging will do'}
            columns={
              !data || !merged
                ? [inFile]
                : overwrite
                  ? [inFile, { label: 'Will be deleted', counts: data.current }]
                  : [
                      inFile,
                      { label: 'New', counts: merged.new },
                      { label: 'Already here', counts: merged.identical },
                      { label: 'Different', counts: merged.different },
                    ]
            }
          />
        )}
        {file && preview.isFetching && <LoadingSpinner />}
        {file && !preview.isFetching && preview.error && (
          <div role="alert" className={styles.error}>
            <p>{preview.error.message}</p>
            <Button size="sm" onClick={() => void preview.refetch()}>
              Try again
            </Button>
          </div>
        )}

        {data && (
          <fieldset className={styles.modes} disabled={busy}>
            <legend>How to import</legend>
            <label className={styles.mode}>
              <input
                type="radio"
                name={`${id}-mode`}
                checked={!overwrite}
                onChange={() => setMode('merge')}
                aria-describedby={`${id}-merge`}
              />
              <span className={styles.modeName}>Merge with my data</span>
              <span id={`${id}-merge`} className={styles.modeText}>
                Keeps everything you have. Adds what is new and skips what is already here.
                {differing > 0 &&
                  ` ${items(differing)} ${differing === 1 ? 'differs' : 'differ'} from yours: ` +
                    'the version in the file is added as a second copy.'}
                {allHere && ' Everything in this file is already here.'}
              </span>
            </label>
            <label className={styles.mode}>
              <input
                type="radio"
                name={`${id}-mode`}
                checked={overwrite}
                onChange={() => setMode('overwrite')}
                aria-describedby={`${id}-overwrite`}
              />
              <span className={styles.modeName}>Overwrite my data</span>
              <span id={`${id}-overwrite`} className={styles.modeText}>
                Deletes everything you have now, then loads the file. This cannot be undone.
              </span>
            </label>
          </fieldset>
        )}
        {data && overwrite && totalOf(data.current) > 0 && (
          <div className={styles.warning}>
            <p>All {items(totalOf(data.current))} you have now will be deleted.</p>
            <Button size="sm" onClick={() => void downloadBackup()} disabled={backup.busy || busy}>
              {backup.busy ? 'Preparing backup…' : 'Download a backup first'}
            </Button>
            {backup.error && <p role="alert">{backup.error}</p>}
          </div>
        )}
        {data && (
          <p className={styles.text}>Imported items get today as their created and edited date.</p>
        )}
        {importing.error && (
          <p role="alert" className={styles.error}>
            {importErrorText(importing.error)}
          </p>
        )}

        <div className={styles.actions}>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          {overwrite ? (
            <Button variant="danger" onClick={() => setConfirming(true)} disabled={!data || busy}>
              Overwrite my data
            </Button>
          ) : (
            <Button variant="primary" onClick={runImport} disabled={!data || allHere || busy}>
              {busy ? 'Importing…' : 'Import'}
            </Button>
          )}
        </div>
      </Modal>
    </>
  )
}
