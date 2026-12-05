import { useEffect, useId, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { setConnectHint } from '../../components/connectHint'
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
const COLLAPSE_KEY = 'pktx.firstRun.collapsed'
const POLL_MS = 3000

type StepId = 'connect' | 'resume' | 'prompts'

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

function StepRow({
  id,
  done,
  title,
  expanded,
  onToggle,
  summary,
  children,
}: {
  id: StepId
  done: boolean
  title: string
  expanded: boolean
  onToggle: (id: StepId) => void
  summary?: ReactNode
  children: ReactNode
}) {
  const panelId = `setup-step-${id}`
  return (
    <li className={styles.step}>
      <div className={styles.row}>
        <Button
          variant="secondary"
          size="sm"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={() => onToggle(id)}
        >
          <span className={done ? styles.checkOn : styles.checkOff} aria-hidden="true">
            {done ? '✓' : '○'}
          </span>
          {title}
          <span className={styles.srOnly}>{done ? 'Done' : 'Not yet'}</span>
        </Button>
        {!expanded && summary}
      </div>
      {expanded && (
        <div id={panelId} className={styles.panel}>
          {children}
        </div>
      )}
    </li>
  )
}

/**
 * Home checklist. One step open. Connect points at the header button.
 * The chip closes the panel. "Start empty" dismisses the walk and creates nothing.
 */
export default function FirstRun() {
  const qc = useQueryClient()
  const [dismissed, setDismissed] = useStoredState(DISMISS_KEY, false, isBool)
  const [collapsed, setCollapsed] = useStoredState(COLLAPSE_KEY, false, isBool)
  const [pinned, setPinned] = useState<StepId | 'none' | null>(null)
  const me = useMe()
  const resumes = useResumeList()
  const accomplishments = useAccomplishmentList()

  const connected = Boolean(me.data?.mcp_connected_at)
  const resume = pickResume(resumes.data)
  const accomplishment = accomplishments.data?.[0]
  const resumeId = resume?.id
  const accomplishmentId = accomplishment?.id
  const doneCount = Number(connected) + Number(resumeId != null) + Number(accomplishmentId != null)
  const panelOpen = !dismissed && !collapsed
  const firstOpen: StepId | null = !connected
    ? 'connect'
    : !resume
      ? 'resume'
      : !accomplishment
        ? 'prompts'
        : null
  const expanded: StepId | null = pinned === 'none' ? null : (pinned ?? firstOpen)

  const toggle = (id: StepId) => {
    setPinned(expanded === id ? 'none' : id)
  }

  const onChip = () => {
    if (dismissed) {
      setDismissed(false)
      setCollapsed(false)
      return
    }
    setCollapsed(!collapsed)
  }

  useEffect(() => {
    const hint = panelOpen && expanded === 'connect' && !connected
    setConnectHint(hint)
    return () => setConnectHint(false)
  }, [panelOpen, expanded, connected])

  useEffect(() => {
    if (!panelOpen || expanded == null) return
    const key =
      expanded === 'connect' && !connected
        ? meKey
        : expanded === 'resume' && resumeId == null
          ? resumeKeys.lists()
          : expanded === 'prompts' && accomplishmentId == null
            ? accomplishmentKeys.lists()
            : null
    if (key == null) return
    const refresh = () => {
      void qc.invalidateQueries({ queryKey: key })
    }
    refresh()
    const id = window.setInterval(refresh, POLL_MS)
    return () => window.clearInterval(id)
  }, [panelOpen, expanded, connected, resumeId, accomplishmentId, qc])

  return (
    <section className={styles.checklist} aria-labelledby="setup-heading">
      <div className={styles.header}>
        <h2 id="setup-heading" className={styles.srOnly}>
          Get set up
        </h2>
        <Button
          size="sm"
          aria-expanded={panelOpen}
          aria-controls="setup-steps"
          onClick={onChip}
        >
          {dismissed ? 'Show setup' : `Setup ${doneCount} of 3`}
        </Button>
      </div>
      {panelOpen && (
        <>
          <ol id="setup-steps" className={styles.steps}>
            <StepRow
              id="connect"
              done={connected}
              title="Connect an assistant"
              expanded={expanded === 'connect'}
              onToggle={toggle}
              summary={
                connected ? (
                  <p className={styles.status} role="status">
                    Connected
                  </p>
                ) : undefined
              }
            >
              <p className={styles.status} role="status">
                {connected ? 'Connected' : 'Waiting for the first tool call'}
              </p>
              {!connected && (
                <p className={styles.lead}>
                  Connect AI is in the header. Follow it, then come back here.
                </p>
              )}
              <Link className={styles.link} to="/connect">
                Open Connect
              </Link>
            </StepRow>
            <StepRow
              id="resume"
              done={Boolean(resume)}
              title="Add a resume"
              expanded={expanded === 'resume'}
              onToggle={toggle}
              summary={
                resume ? (
                  <Link className={styles.link} to={`/resumes/${resume.id}`}>
                    Open resume
                  </Link>
                ) : undefined
              }
            >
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
            </StepRow>
            <StepRow
              id="prompts"
              done={Boolean(accomplishment)}
              title="Try a few prompts"
              expanded={expanded === 'prompts'}
              onToggle={toggle}
              summary={
                accomplishment ? (
                  <Link className={styles.link} to={`/accomplishments/${accomplishment.id}`}>
                    {accomplishment.title}
                  </Link>
                ) : undefined
              }
            >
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
            </StepRow>
          </ol>
          <Button variant="link" size="sm" onClick={() => setDismissed(true)}>
            No assistant? Start empty
          </Button>
        </>
      )}
    </section>
  )
}
