import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { Circle, CircleCheck, ListChecks } from 'lucide-react'
import { ICON_SIZE } from '../../theme'
import ConnectButton from '../../components/ConnectButton'
import { TEST_PROMPT } from '../../components/connect/ConnectContent'
import { CopyButton } from '../../components/connect/CopyButton'
import { ExternalLink } from '../../components/ExternalLink'
import { SAMPLE_RESUME_URL } from '../../components/ImportResumeDialog'
import { Button } from '../../components/Button'
import { IconButton } from '../../components/IconButton'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { useToast } from '../../components/toast'
import { useStoredState } from '../../hooks/useStoredState'
import {
  isBool,
  SETUP_STARTED_KEY,
  SETUP_MANUAL_KEY,
  useSetupDismissed,
} from '../../hooks/setupGuide'
import {
  accomplishmentKeys,
  applicationKeys,
  meKey,
  resumeKeys,
  useAccomplishmentList,
  useApplicationList,
  useMe,
  useResetSetup,
  useResumeList,
} from '../../hooks/queries'
import type { ResumeVersionSummary } from '../../types'
import { cx } from '../../utils/cx'
import { formatDate } from '../../utils/formatDate'
import {
  JOB_PROMPT,
  MORE_PROMPTS,
  RESUME_PROMPT,
  WIN_PROMPT,
  WORK_PROMPTS,
  type FirstRunPrompt,
} from './firstRunPrompts'
import styles from './FirstRun.module.css'

const POLL_MS = 3000

type StepId = 'connect' | 'resume' | 'win' | 'job' | 'work'
type ManualChecks = Partial<Record<StepId, boolean>>

const STEP_ORDER: StepId[] = ['connect', 'resume', 'win', 'job', 'work']

const isManualChecks = (value: unknown): value is ManualChecks =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.entries(value).every(
    ([key, v]) => (STEP_ORDER as string[]).includes(key) && typeof v === 'boolean',
  )

const TOTAL = STEP_ORDER.length

function pickResume(rows: ResumeVersionSummary[]): ResumeVersionSummary | undefined {
  return rows.find((row) => row.is_default) ?? rows[0]
}

/** Timestamps arrive with up to microseconds; Date.parse wants at most milliseconds. */
function toTime(value: string): number {
  return Date.parse(value.replace(/(\.\d{3})\d+/, '$1'))
}

/** Rows created since setup last restarted (all rows if it never was). */
function sinceStart<T extends { created_at: string }>(rows: T[] | undefined, start: string | null): T[] {
  if (!rows) return []
  if (!start) return rows
  const t = toTime(start)
  return rows.filter((row) => toTime(row.created_at) >= t)
}

/** "Or add one yourself" on the list page, for steps an assistant would otherwise do. */
function AddYourself({ to }: { to: string }) {
  return (
    <p className={styles.lead}>
      Or{' '}
      <Link className={styles.link} to={to}>
        add one yourself
      </Link>
      .
    </p>
  )
}

/** Step 1: any successful tool call stamps the connection, which checks the step. */
const CHECK_PROMPT: FirstRunPrompt = { id: 'check', title: 'Check it works', text: TEST_PROMPT }

function PromptCard({ prompt, waiting = false }: { prompt: FirstRunPrompt; waiting?: boolean }) {
  return (
    <div className={styles.prompt}>
      <div className={styles.promptHead}>
        <p className={styles.promptTitle}>{prompt.title}</p>
        {waiting && <span className={styles.promptTag}>After step 4</span>}
      </div>
      {prompt.note && <p className={styles.promptNote}>{prompt.note}</p>}
      <p className={styles.promptText}>{prompt.text}</p>
      <CopyButton text={prompt.text} label={`Copy prompt: ${prompt.title}`} />
    </div>
  )
}

function StepRow({
  id,
  done,
  title,
  expanded,
  onToggle,
  onCheck,
  summary,
  children,
}: {
  id: StepId
  done: boolean
  title: string
  expanded: boolean
  onToggle: (id: StepId) => void
  onCheck: (id: StepId) => void
  summary?: ReactNode
  children: ReactNode
}) {
  const panelId = `setup-step-${id}`
  return (
    <li className={styles.step}>
      <div className={styles.row}>
        <IconButton
          icon={done ? CircleCheck : Circle}
          iconSize={ICON_SIZE.lg}
          tone="neutral"
          label={done ? `Mark “${title}” not done` : `Mark “${title}” done`}
          aria-pressed={done}
          className={cx(styles.check, done && styles.checkOn)}
          onClick={() => onCheck(id)}
        />
        <Button
          variant="secondary"
          size="sm"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={() => onToggle(id)}
        >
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
 * Home setup checklist: connect, resume, a win, a job, then put it to work.
 * Shows where the user is and points at the place in the app where each thing
 * lives; the how-to stays on those pages (Connect, Resumes, the list pages).
 * One step open at a time. A step that finishes while open stays open to show
 * its result until the user moves on.
 *
 * Hide minimizes it to a corner icon (click to bring it back). Restart steps is
 * separate: it unchecks every step so they can be done again.
 */
export default function FirstRun() {
  const qc = useQueryClient()
  const toast = useToast()
  const [hidden, setHidden] = useSetupDismissed()
  const [started, setStarted] = useStoredState(SETUP_STARTED_KEY, false, isBool)
  const [manual, setManual] = useStoredState<ManualChecks>(SETUP_MANUAL_KEY, {}, isManualChecks)
  const [confirmingRestart, setConfirmingRestart] = useState(false)
  const restart = useResetSetup()
  const [pinned, setPinned] = useState<StepId | 'none' | null>(null)
  const me = useMe()
  const resumes = useResumeList()
  const accomplishments = useAccomplishmentList()
  const applications = useApplicationList()

  const loaded =
    me.isSuccess && resumes.isSuccess && accomplishments.isSuccess && applications.isSuccess
  const connectedAt = me.data?.mcp_connected_at ?? null
  const connected = connectedAt != null
  const startedAt = me.data?.setup_started_at ?? null
  const resume = pickResume(sinceStart(resumes.data, startedAt))
  const wins = sinceStart(accomplishments.data, startedAt)
  const win = wins[0]
  const jobs = sinceStart(applications.data, startedAt)
  const job = jobs[0]
  // Step 5 checks itself when the assistant links something to a job.
  const linkedJob = jobs.find((row) => (row.link_count ?? 0) > 0)
  // What the data says. Not job hunting? Step 4 can stay unchecked.
  const auto: Record<StepId, boolean> = {
    connect: connected,
    resume: resume != null,
    win: win != null,
    job: job != null,
    work: linkedJob != null,
  }
  // The user's own check or uncheck wins over the data.
  const done = Object.fromEntries(
    STEP_ORDER.map((id) => [id, manual[id] ?? auto[id]]),
  ) as Record<StepId, boolean>
  const doneCount = STEP_ORDER.filter((id) => done[id]).length
  const allDone = doneCount === TOTAL
  const firstOpen: StepId | null = STEP_ORDER.find((id) => !done[id]) ?? null
  // A user who already had everything before the checklist ever showed work
  // left starts minimized; it is there if they want it.
  const minimized = hidden || (allDone && !started)
  const panelOpen = loaded && !minimized
  const expanded: StepId | null = pinned === 'none' ? null : (pinned ?? firstOpen)
  // The open step's data is not there yet (a manual check does not stop the wait).
  const waiting = expanded != null && !auto[expanded]

  // Remember that setup was in progress here.
  useEffect(() => {
    if (loaded && !allDone && !started) setStarted(true)
  }, [loaded, allDone, started, setStarted])

  // When the open step finishes, keep it open so its result shows.
  const prevFirstOpen = useRef<StepId | null | undefined>(undefined)
  useEffect(() => {
    if (!loaded) return
    const prev = prevFirstOpen.current
    prevFirstOpen.current = firstOpen
    if (prev == null || prev === firstOpen) return
    setPinned((current) => current ?? prev)
  }, [loaded, firstOpen])

  // While the open step waits on the assistant, refresh what would finish it.
  useEffect(() => {
    if (!panelOpen || expanded == null || !waiting) return
    const keys =
      expanded === 'connect'
        ? [meKey]
        : expanded === 'resume'
          ? [resumeKeys.lists()]
          : expanded === 'win'
            ? [accomplishmentKeys.lists()]
            : [applicationKeys.lists()]
    const refresh = () => {
      if (document.visibilityState === 'hidden') return
      keys.forEach((queryKey) => void qc.invalidateQueries({ queryKey }))
    }
    const id = window.setInterval(refresh, POLL_MS)
    return () => window.clearInterval(id)
  }, [panelOpen, expanded, waiting, qc])

  if (!loaded) return null

  if (minimized) {
    const label = `Setup guide · ${doneCount} of ${TOTAL} done`
    return (
      // Not IconButton: the dock icon carries a count badge and a hover label.
      <button
        type="button"
        className={styles.dock}
        aria-label={`Show setup guide, ${doneCount} of ${TOTAL} done`}
        onClick={() => {
          setStarted(true)
          setHidden(false)
        }}
      >
        <ListChecks size={ICON_SIZE.xl} aria-hidden="true" />
        <span className={styles.dockBadge} aria-hidden="true">
          {doneCount}/{TOTAL}
        </span>
        <span className={styles.dockTip} aria-hidden="true">
          {label}
        </span>
      </button>
    )
  }

  const onRestart = () => {
    restart.mutate(undefined, {
      onSuccess: () => {
        // A fresh walk: open the first step, not whichever was open before.
        prevFirstOpen.current = undefined
        setPinned(null)
        setManual({})
        setStarted(true)
        setHidden(false)
        setConfirmingRestart(false)
      },
      onError: (error) => {
        setConfirmingRestart(false)
        toast.error(error instanceof Error ? error.message : 'Could not restart setup')
      },
    })
  }

  const toggle = (id: StepId) => {
    setPinned(expanded === id ? 'none' : id)
  }
  // Flip a step by hand. Flipping back to what the data says drops the override.
  const check = (id: StepId) => {
    const value = !done[id]
    const next = { ...manual }
    if (value === auto[id]) delete next[id]
    else next[id] = value
    setManual(next)
  }
  const next =
    firstOpen != null ? (
      <Button variant="primary" size="sm" onClick={() => setPinned(null)}>
        Next step
      </Button>
    ) : null
  const jobTitle = job ? `${job.position} at ${job.company}` : ''
  // What works now comes first; job prompts wait at the end until step 4.
  const workPrompts = job
    ? WORK_PROMPTS
    : [...WORK_PROMPTS.filter((p) => !p.needsJob), ...WORK_PROMPTS.filter((p) => p.needsJob)]

  const assistantChoice = (
    <div className={styles.choice}>
      <p className={styles.choiceTitle}>With your assistant</p>
      <p className={styles.lead}>
        Paste or attach your resume in any format. Your assistant turns it into a pktx resume.
      </p>
      <PromptCard prompt={RESUME_PROMPT} />
    </div>
  )
  // Import lives on the Resumes page; home only says how to get there.
  const importChoice = (
    <div className={styles.choice}>
      <p className={styles.choiceTitle}>Import a JSON Resume</p>
      <ol className={styles.howto}>
        <li>
          Go to{' '}
          <Link className={styles.link} to="/resumes">
            Resumes
          </Link>
          .
        </li>
        <li>Click Import JSON Resume, then upload or paste your file.</li>
        <li>Come back to Home.</li>
      </ol>
      <p className={styles.lead}>
        New to{' '}
        <ExternalLink className={styles.link} href="https://jsonresume.org">
          JSON Resume
        </ExternalLink>
        ? Try the{' '}
        <a className={styles.link} href={SAMPLE_RESUME_URL} download>
          sample resume
        </a>
        .
      </p>
    </div>
  )

  return (
    <section className={styles.checklist} aria-labelledby="setup-heading">
      <div className={styles.header}>
        <div className={styles.titles}>
          <h2 id="setup-heading" className={styles.heading}>
            {allDone ? 'You’re set up' : 'Get set up'}
          </h2>
          <p className={styles.tagline}>Your career data, in every assistant you use.</p>
        </div>
        <span className={styles.count}>
          {doneCount} of {TOTAL} done
        </span>
      </div>
      <ol id="setup-steps" className={styles.steps}>
        <StepRow
          id="connect"
          done={done.connect}
          title="Connect an assistant"
          expanded={expanded === 'connect'}
          onToggle={toggle}
          onCheck={check}
          summary={
            connectedAt ? (
              <p className={styles.status}>Connected since {formatDate(connectedAt)}</p>
            ) : undefined
          }
        >
          {connectedAt ? (
            <div className={styles.result}>
              <p className={styles.status} role="status">
                Connected since {formatDate(connectedAt)}
              </p>
              <Link className={styles.link} to="/connect">
                Connect another assistant
              </Link>
              {next}
            </div>
          ) : (
            <>
              <p className={styles.inlineLead}>
                Click <ConnectButton alwaysShowLabel /> in the header to add pktx to your
                assistant.
              </p>
              <p className={styles.lead}>Then ask it this. Its answer checks this step.</p>
              <PromptCard prompt={CHECK_PROMPT} />
            </>
          )}
        </StepRow>
        <StepRow
          id="resume"
          done={done.resume}
          title="Add your resume"
          expanded={expanded === 'resume'}
          onToggle={toggle}
          onCheck={check}
          summary={
            resume ? (
              <Link className={styles.link} to={`/resumes/${resume.id}`}>
                {resume.label}
              </Link>
            ) : undefined
          }
        >
          {resume ? (
            <>
              <p className={styles.status} role="status">
                Resume added: {resume.label}
              </p>
              {next && <div className={styles.result}>{next}</div>}
              <p className={styles.lead}>
                Edit it or download a PDF on{' '}
                <Link className={styles.link} to={`/resumes/${resume.id}`}>
                  its resume page
                </Link>
                .
              </p>
            </>
          ) : (
            <div className={styles.choices}>
              {assistantChoice}
              <div className={styles.divider} aria-hidden="true" />
              {importChoice}
            </div>
          )}
        </StepRow>
        <StepRow
          id="win"
          done={done.win}
          title="Log a win"
          expanded={expanded === 'win'}
          onToggle={toggle}
          onCheck={check}
          summary={
            win ? (
              <Link className={styles.link} to={`/accomplishments/${win.id}`}>
                {win.title}
              </Link>
            ) : undefined
          }
        >
          {win ? (
            <>
              <p className={styles.status} role="status">
                {wins.length} {wins.length === 1 ? 'win' : 'wins'} logged. Your assistant can cite
                them anywhere.
              </p>
              <div className={styles.result}>
                <Link className={styles.link} to="/accomplishments">
                  See Accomplishments
                </Link>
                {next}
              </div>
            </>
          ) : (
            <>
              <PromptCard prompt={WIN_PROMPT} />
              <AddYourself to="/accomplishments" />
            </>
          )}
        </StepRow>
        <StepRow
          id="job"
          done={done.job}
          title="Track a job"
          expanded={expanded === 'job'}
          onToggle={toggle}
          onCheck={check}
          summary={
            job ? (
              <Link className={styles.link} to={`/applications/${job.id}`}>
                {jobTitle}
              </Link>
            ) : undefined
          }
        >
          {job ? (
            <>
              <p className={styles.status} role="status">
                Tracking{' '}
                <Link className={styles.link} to={`/applications/${job.id}`}>
                  {jobTitle}
                </Link>
                . Ask about it from any assistant.
              </p>
              {next && <div className={styles.result}>{next}</div>}
            </>
          ) : (
            <>
              <PromptCard prompt={JOB_PROMPT} />
              <div className={styles.result}>
                <AddYourself to="/applications" />
                <p className={styles.lead}>
                  Not looking?{' '}
                  <Button variant="link" size="sm" onClick={() => setPinned('work')}>
                    Skip to step 5
                  </Button>
                </p>
              </div>
            </>
          )}
        </StepRow>
        <StepRow
          id="work"
          done={done.work}
          title="Put it to work"
          expanded={expanded === 'work'}
          onToggle={toggle}
          onCheck={check}
        >
          {linkedJob ? (
            <p className={styles.status} role="status">
              Your assistant linked {linkedJob.link_count}{' '}
              {linkedJob.link_count === 1 ? 'item' : 'items'} to{' '}
              <Link className={styles.link} to={`/applications/${linkedJob.id}`}>
                {linkedJob.position} at {linkedJob.company}
              </Link>
              .
            </p>
          ) : (
            <p className={styles.lead}>
              {job
                ? 'Your resume, your wins and the job, in one place. Ask your assistant to put them together.'
                : 'Your assistant can already use your resume and wins. Track a job to unlock the rest.'}
            </p>
          )}
          <div className={styles.prompts}>
            {workPrompts.map((prompt) => (
              <PromptCard key={prompt.id} prompt={prompt} waiting={!job && prompt.needsJob} />
            ))}
          </div>
          {!done.work && (
            <div className={styles.result}>
              <Button size="sm" onClick={() => check('work')}>
                I tried it
              </Button>
              {job && (
                <p className={styles.status}>Or let a job prompt check this step on its own.</p>
              )}
            </div>
          )}
        </StepRow>
      </ol>
      {allDone && (
        <div className={styles.more}>
          <p className={styles.choiceTitle}>More to try</p>
          <div className={styles.prompts}>
            {MORE_PROMPTS.map((prompt) => (
              <PromptCard key={prompt.id} prompt={prompt} />
            ))}
          </div>
          <p className={styles.lead}>
            Same data in every assistant:{' '}
            <Link className={styles.link} to="/connect">
              connect another one
            </Link>
            .
          </p>
        </div>
      )}
      <div className={styles.footer}>
        <Button variant="link" size="sm" onClick={() => setConfirmingRestart(true)}>
          Restart steps
        </Button>
        {allDone ? (
          <Button variant="primary" size="sm" onClick={() => setHidden(true)}>
            Done
          </Button>
        ) : (
          <Button size="sm" onClick={() => setHidden(true)}>
            Hide
          </Button>
        )}
      </div>
      {confirmingRestart && (
        <ConfirmDialog
          message="Uncheck all five steps so you can do them again? Nothing is deleted. Your assistant reconnects on its next call."
          confirmLabel="Restart"
          busy={restart.isPending}
          onConfirm={onRestart}
          onCancel={() => setConfirmingRestart(false)}
        />
      )}
    </section>
  )
}
