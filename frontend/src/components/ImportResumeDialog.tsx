import { useId, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { resumeKeys } from '../hooks/queries'
import { createResume } from '../services/api'
import { ApiClientError } from '../services/api/client'
import type { Resume, ResumeVersion } from '../types'
import { Button } from './Button'
import { FormField } from './EditForm'
import { Modal } from './Modal'
import styles from './ImportResumeDialog.module.css'

/** A filled-in example, served from frontend/public. Backend test keeps it valid. */
export const SAMPLE_RESUME_URL = '/sample-resume.json'

function parseResume(text: string): Resume {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    throw new Error('That is not valid JSON.')
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('A JSON Resume is a JSON object.')
  }
  return value as Resume
}

function labelFor(data: Resume): string {
  const name = data.basics?.name
  return typeof name === 'string' && name.trim() ? name.trim() : 'Imported resume'
}

function messageOf(error: unknown): string {
  if (error instanceof ApiClientError) return error.message
  if (error instanceof Error) return error.message
  return 'Could not import the resume'
}

interface ImportResumeDialogProps {
  onClose: () => void
  /** Called with the new resume after it is saved and the lists are refreshed. */
  onImported?: (resume: ResumeVersion) => void
}

/**
 * Upload or paste one JSON Resume document and save it through the existing
 * create endpoint. Used by the Resumes page and the home setup checklist.
 */
export function ImportResumeDialog({ onClose, onImported }: ImportResumeDialogProps) {
  const headingId = useId()
  const fileId = useId()
  const pasteId = useId()
  const qc = useQueryClient()
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const onFile = async (file: File | undefined) => {
    if (!file) return
    setText(await file.text())
    setError(null)
  }

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      const data = parseResume(text)
      const created = await createResume(labelFor(data), data)
      await qc.invalidateQueries({ queryKey: resumeKeys.lists() })
      onImported?.(created)
      onClose()
    } catch (err) {
      setError(messageOf(err))
      setBusy(false)
    }
  }

  return (
    <Modal labelledBy={headingId} onClose={busy ? () => undefined : onClose} className={styles.dialog}>
      <h2 id={headingId} className={styles.heading}>
        Import a JSON Resume
      </h2>
      <p className={styles.lead}>
        Upload a <code>.json</code> file in the{' '}
        <a href="https://jsonresume.org/schema" target="_blank" rel="noopener noreferrer">
          JSON Resume
        </a>{' '}
        format, or paste its contents. No file?{' '}
        <a href={SAMPLE_RESUME_URL} download>
          Download a sample
        </a>
        .
      </p>
      <FormField label="JSON Resume file" htmlFor={fileId}>
        <input
          id={fileId}
          className={styles.file}
          type="file"
          accept="application/json,.json"
          onChange={(event) => void onFile(event.target.files?.[0])}
        />
      </FormField>
      <FormField
        label="Or paste JSON"
        htmlFor={pasteId}
        error={error ? { type: 'validate', message: error } : undefined}
      >
        <textarea
          id={pasteId}
          className={styles.paste}
          value={text}
          spellCheck={false}
          onChange={(event) => setText(event.target.value)}
        />
      </FormField>
      <div className={styles.actions}>
        <Button onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button variant="primary" onClick={() => void submit()} disabled={busy || !text.trim()}>
          {busy ? 'Importing…' : 'Import'}
        </Button>
      </div>
    </Modal>
  )
}
