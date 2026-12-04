import { useEffect, useId, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import ConnectContent from '../../components/connect/ConnectContent'
import { CopyButton } from '../../components/connect/CopyButton'
import PdfDownload from '../../components/PdfDownload'
import { Button } from '../../components/Button'
import { FormField } from '../../components/EditForm'
import { useStoredState } from '../../hooks/useStoredState'
import {
  accomplishmentKeys,
  meKey,
  resumeKeys,
  useAccomplishmentList,
  useMe,
  useResumeList,
} from '../../hooks/queries'
import { createResume, fetchResumePdf } from '../../services/api'
import { ApiClientError } from '../../services/api/client'
import type { Resume, ResumeVersionSummary } from '../../types'
import { MORE_PROMPTS, RESUME_PROMPT, type FirstRunPrompt } from './firstRunPrompts'
import styles from './FirstRun.module.css'

const DISMISS_KEY = 'pktx.firstRun.dismissed'
const POLL_MS = 3000

const isBool = (value: unknown): value is boolean => value === true || value === false

function pickResume(rows: ResumeVersionSummary[] | undefined): ResumeVersionSummary | undefined {
  if (!rows?.length) return undefined
  return rows.find((row) => row.is_default) ?? rows[0]
}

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
  return 'Could not create the resume'
}

function Step({
  done,
  title,
  children,
}: {
  done: boolean
  title: string
  children: ReactNode
}) {
  return (
    <li className={styles.step}>
      <h3 className={styles.stepTitle}>
        <span className={done ? styles.checkOn : styles.checkOff} aria-hidden="true">
          {done ? '✓' : '○'}
        </span>
        {title}
        <span className={styles.srOnly}>{done ? 'Done' : 'Not yet'}</span>
      </h3>
      {children}
    </li>
  )
}

function PromptCard({ prompt }: { prompt: FirstRunPrompt }) {
  return (
    <div className={styles.prompt}>
      <p className={styles.promptTitle}>{prompt.title}</p>
      <p className={styles.promptText}>{prompt.text}</p>
      <CopyButton text={prompt.text} label={`Copy prompt: ${prompt.title}`} />
    </div>
  )
}

function JsonResumeImport() {
  const fileId = useId()
  const pasteId = useId()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (!open) {
    return (
      <Button variant="link" size="sm" onClick={() => setOpen(true)}>
        Upload or paste a JSON Resume
      </Button>
    )
  }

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
      await createResume(labelFor(data), data)
      await qc.invalidateQueries({ queryKey: resumeKeys.lists() })
      setText('')
      setOpen(false)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={styles.import}>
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
      <div className={styles.importActions}>
        <Button size="sm" onClick={() => void submit()} disabled={busy || !text.trim()}>
          {busy ? 'Creating…' : 'Create resume'}
        </Button>
        <Button variant="link" size="sm" onClick={() => setOpen(false)} disabled={busy}>
          Cancel
        </Button>
      </div>
    </div>
  )
}

/**
 * Home checklist: connect, add a resume, try a few prompts.
 * Checks follow server data. Dismiss and "Start empty" only hide it.
 */
export default function FirstRun() {
  const qc = useQueryClient()
  const [dismissed, setDismissed] = useStoredState(DISMISS_KEY, false, isBool)
  const me = useMe()
  const resumes = useResumeList()
  const accomplishments = useAccomplishmentList()

  const connected = Boolean(me.data?.mcp_connected_at)
  const resume = pickResume(resumes.data)
  const accomplishment = accomplishments.data?.[0]
  const pending = !connected || !resume || !accomplishment

  useEffect(() => {
    if (dismissed || !pending) return
    const id = window.setInterval(() => {
      void qc.invalidateQueries({ queryKey: meKey })
      void qc.invalidateQueries({ queryKey: resumeKeys.lists() })
      void qc.invalidateQueries({ queryKey: accomplishmentKeys.lists() })
    }, POLL_MS)
    return () => window.clearInterval(id)
  }, [dismissed, pending, qc])

  if (dismissed) {
    return (
      <div className={styles.reopen}>
        <Button size="sm" onClick={() => setDismissed(false)}>
          Show setup checklist
        </Button>
      </div>
    )
  }

  return (
    <section className={styles.checklist} aria-labelledby="setup-heading">
      <div className={styles.header}>
        <h2 id="setup-heading" className={styles.title}>
          Get set up
        </h2>
        <Button variant="link" size="sm" onClick={() => setDismissed(true)}>
          Hide checklist
        </Button>
      </div>
      <ol className={styles.steps}>
        <Step done={connected} title="Connect an assistant">
          <p className={styles.status} role="status">
            {connected ? 'Connected' : 'Waiting for the first tool call'}
          </p>
          <ConnectContent />
        </Step>
        <Step done={Boolean(resume)} title="Add a resume">
          <p className={styles.lead}>
            Paste or attach a resume in your assistant. Any format is fine.
          </p>
          <PromptCard prompt={RESUME_PROMPT} />
          <JsonResumeImport />
          {resume && (
            <div className={styles.result}>
              <Link className={styles.link} to={`/resumes/${resume.id}`}>
                Open resume
              </Link>
              <PdfDownload fetchPdf={(theme) => fetchResumePdf(resume.id, theme)} />
            </div>
          )}
        </Step>
        <Step done={Boolean(accomplishment)} title="Try a few prompts">
          <div className={styles.prompts}>
            {MORE_PROMPTS.map((prompt) => (
              <PromptCard key={prompt.id} prompt={prompt} />
            ))}
          </div>
          {accomplishment && (
            <p className={styles.result}>
              <Link className={styles.link} to={`/accomplishments/${accomplishment.id}`}>
                {accomplishment.title}
              </Link>
            </p>
          )}
        </Step>
      </ol>
      <Button variant="link" size="sm" onClick={() => setDismissed(true)}>
        No assistant? Start empty
      </Button>
    </section>
  )
}
