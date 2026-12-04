import { useCallback, useEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react'
import { Link } from 'react-router'
import { useUser } from '@clerk/clerk-react'
import { Briefcase, ChevronLeft, ChevronRight, FileText, Trophy, StickyNote, Users, Bot } from 'lucide-react'
import { ICON_SIZE } from '../../theme'
import {
  useAccomplishmentList,
  useApplicationList,
  useContactList,
  useGlobalSearch,
  useNoteList,
  useResumeList,
  useAllTags,
} from '../../hooks/queries'
import { IconButton } from '../../components/IconButton'
import { SearchBar } from '../../components/SearchBar'
import FirstRun from './FirstRun'
import type { SearchResult } from '../../types'
import { useDebouncedSearch } from '../../hooks/useDebouncedSearch'
import {
  ACTIVE_APPLICATION_STATUSES,
  applicationsPath,
  isActiveApplicationStatus,
} from '../../schemas/application'
import styles from './HomeView.module.css'

// ─── Search results ────────────────────────────────────────────────────────────

const TYPE_ORDER = ['resume', 'application', 'accomplishment', 'note', 'contact', 'communication']
const TYPE_LABELS: Record<string, string> = {
  resume: 'Resumes',
  application: 'Applications',
  accomplishment: 'Accomplishments',
  note: 'Notes',
  contact: 'Contacts',
  communication: 'Communications',
}

function SearchResults({ results, loading }: { results: SearchResult[]; loading: boolean }) {
  if (loading) {
    return <p className={styles.searchHint}>Searching...</p>
  }

  if (results.length === 0) {
    return <p className={styles.searchHint}>No results.</p>
  }

  const grouped = new Map<string, SearchResult[]>()
  for (const r of results) {
    if (!grouped.has(r.type)) grouped.set(r.type, [])
    grouped.get(r.type)!.push(r)
  }

  const orderedTypes = TYPE_ORDER.filter((t) => grouped.has(t))

  return (
    <div className={styles.searchResults}>
      {orderedTypes.map((type) => {
        const items = grouped.get(type)!
        return (
          <div key={type} className={styles.searchGroup}>
            <div className={styles.searchGroupHeader}>
              {TYPE_LABELS[type] ?? type} <span className={styles.searchGroupCount}>{items.length}</span>
            </div>
            <ul className={styles.searchResultList}>
              {items.map((item) => (
                <li key={`${item.type}-${item.id}`}>
                  <Link to={item.url} className={styles.searchResultRow}>
                    <span className={styles.searchResultTitle}>{item.title}</span>
                    {item.subtitle && (
                      <span className={styles.searchResultSub}>{item.subtitle}</span>
                    )}
                    {item.snippet && (
                      <span className={styles.searchResultSnippet}>{item.snippet}</span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </div>
  )
}

// ─── Ideas ────────────────────────────────────────────────────────────────────

const IDEAS = [
  {
    icon: Bot,
    title: 'Chat with your own career data',
    body: 'Connect Claude, ChatGPT, or another assistant over MCP and ask it to draft a cover letter from your real accomplishments.',
  },
  {
    icon: Briefcase,
    title: 'Pull full context for one application',
    body: 'Get every linked accomplishment, contact, and note for a job in a single call — built for interview prep.',
  },
  {
    icon: FileText,
    title: 'Link the story behind each resume',
    body: 'Connect a resume to the applications and accomplishments that justify it, so nothing lives in a silo.',
  },
  {
    icon: Trophy,
    title: 'Bank wins before you need them',
    body: 'Log accomplishments as they happen so review season and resume rewrites start with proof, not memory.',
  },
  {
    icon: Users,
    title: 'Keep every touchpoint on the record',
    body: 'Attach calls and emails to a contact and see your whole relationship with a recruiter in one timeline.',
  },
  {
    icon: StickyNote,
    title: 'Tag once, find everywhere',
    body: 'A shared tag like "python" or "remote" surfaces the resumes, notes, and accomplishments that share it — search across all of it at once.',
  },
]

const IDEA_INTERVAL_MS = 7000

function ideaIndex(next: number): number {
  return ((next % IDEAS.length) + IDEAS.length) % IDEAS.length
}

function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false
}

function IdeaScroller() {
  const viewportRef = useRef<HTMLDivElement>(null)
  const indexRef = useRef(0)
  // While a button or auto-advance is scrolling, ignore in-between scroll
  // positions so the dots don't snap back to the slide we're leaving.
  const scrollTarget = useRef<number | null>(null)
  const [index, setIndex] = useState(0)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [pressed, setPressed] = useState(false)
  const paused = hovered || focused || pressed

  const show = useCallback((next: number) => {
    const i = ideaIndex(next)
    indexRef.current = i
    setIndex(i)
    const el = viewportRef.current
    if (!el || el.clientWidth === 0) return
    scrollTarget.current = i
    el.scrollTo({
      left: i * el.clientWidth,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    })
    window.setTimeout(() => {
      if (scrollTarget.current === i) scrollTarget.current = null
    }, 700)
  }, [])

  // Touch and trackpad move the scrollport directly. A fling can keep
  // scrolling after the last scroll event, so settle on scrollend too.
  useEffect(() => {
    const el = viewportRef.current
    if (!el) return

    const apply = () => {
      if (el.clientWidth === 0) return
      const i = Math.min(IDEAS.length - 1, Math.max(0, Math.round(el.scrollLeft / el.clientWidth)))
      if (scrollTarget.current !== null) {
        if (Math.abs(el.scrollLeft - scrollTarget.current * el.clientWidth) <= 2) scrollTarget.current = null
        return
      }
      if (i !== indexRef.current) {
        indexRef.current = i
        setIndex(i)
      }
    }

    let timer = 0
    const onScroll = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(apply, 80)
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    el.addEventListener('scrollend', apply)
    return () => {
      el.removeEventListener('scroll', onScroll)
      el.removeEventListener('scrollend', apply)
      window.clearTimeout(timer)
    }
  }, [])

  useEffect(() => {
    const el = viewportRef.current
    if (!el) return
    const onResize = () => {
      if (el.clientWidth === 0) return
      el.scrollTo({ left: indexRef.current * el.clientWidth, behavior: 'auto' })
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    if (paused || prefersReducedMotion()) return
    const id = window.setInterval(() => show(indexRef.current + 1), IDEA_INTERVAL_MS)
    return () => window.clearInterval(id)
  }, [paused, index, show])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault()
      show(indexRef.current + 1)
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      show(indexRef.current - 1)
    }
  }

  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false)
  }

  return (
    <div
      className={styles.ideaScroller}
      onKeyDown={onKeyDown}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={onBlur}
      onPointerDown={() => setPressed(true)}
      onPointerUp={() => setPressed(false)}
      onPointerCancel={() => setPressed(false)}
      onPointerLeave={() => setPressed(false)}
    >
      <div
        ref={viewportRef}
        className={styles.ideaViewport}
        role="region"
        aria-roledescription="carousel"
        aria-label="Ideas"
        tabIndex={0}
      >
        {IDEAS.map((idea, i) => {
          const Icon = idea.icon
          return (
            <div
              key={idea.title}
              className={styles.ideaCard}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${IDEAS.length}`}
              aria-hidden={i === index ? undefined : true}
            >
              <Icon size={ICON_SIZE['2xl']} className={styles.ideaIcon} />
              <span className={styles.ideaTitle}>{idea.title}</span>
              <p className={styles.ideaBody}>{idea.body}</p>
            </div>
          )
        })}
      </div>
      <div className={styles.ideaControls}>
        <IconButton
          className={styles.ideaNav}
          icon={ChevronLeft}
          iconSize={ICON_SIZE.lg}
          label="Previous idea"
          onClick={() => show(index - 1)}
        />
        <div className={styles.ideaDots}>
          {IDEAS.map((idea, i) => (
            <button
              key={idea.title}
              type="button"
              className={`${styles.ideaDot}${i === index ? ` ${styles.ideaDotActive}` : ''}`}
              aria-label={`Show idea ${i + 1}: ${idea.title}`}
              aria-current={i === index ? 'true' : undefined}
              onClick={() => show(i)}
            />
          ))}
        </div>
        <IconButton
          className={styles.ideaNav}
          icon={ChevronRight}
          iconSize={ICON_SIZE.lg}
          label="Next idea"
          onClick={() => show(index + 1)}
        />
      </div>
    </div>
  )
}

// ─── Stats ────────────────────────────────────────────────────────────────────

// ─── Home ─────────────────────────────────────────────────────────────────────

export default function HomeView() {
  const { user } = useUser()
  const firstName = user?.firstName ?? null

  const {
    search: searchValue,
    setSearch: handleSearchChange,
    debounced: debouncedSearch,
  } = useDebouncedSearch()

  const tagsQuery = useAllTags()
  const allTags = tagsQuery.data ?? []

  const hasSearch = debouncedSearch.text.length > 0 || debouncedSearch.tags.length > 0
  const searchQuery = useGlobalSearch({
    q: debouncedSearch.text || undefined,
    tags: debouncedSearch.tags.length > 0 ? debouncedSearch.tags : undefined,
    enabled: hasSearch,
  })

  const resumes = useResumeList()
  const applications = useApplicationList()
  const notes = useNoteList()
  const accomplishments = useAccomplishmentList()
  const contacts = useContactList()

  const ready =
    resumes.isSuccess &&
    applications.isSuccess &&
    notes.isSuccess &&
    accomplishments.isSuccess &&
    contacts.isSuccess

  const stats = ready
    ? {
        resumes: resumes.data.length,
        applications: applications.data.length,
        activeApplications: applications.data.filter((a) =>
          isActiveApplicationStatus(a.status),
        ).length,
        notes: notes.data.length,
        accomplishments: accomplishments.data.length,
        contacts: contacts.data.length,
      }
    : null

  return (
    <div className={styles.container}>
      <div className={styles.statsGrid}>
        {/* Not one big link: the card holds a second link ("N active"). The
            main link stretches over the card; the sub-link sits above it. */}
        <div className={styles.statCard}>
          <Link to="/applications" className={styles.statCardLink}>
            <span className={styles.statLabel}>Applications</span>
            <span className={styles.statValue}>{stats === null ? '—' : stats.applications}</span>
          </Link>
          {stats !== null && stats.activeApplications > 0 && (
            <Link to={applicationsPath(ACTIVE_APPLICATION_STATUSES)} className={styles.statSubLink}>
              {stats.activeApplications} active
            </Link>
          )}
        </div>

        <Link to="/resumes" className={styles.statCard}>
          <span className={styles.statLabel}>Resumes</span>
          <span className={styles.statValue}>{stats === null ? '—' : stats.resumes}</span>
        </Link>

        <Link to="/accomplishments" className={styles.statCard}>
          <span className={styles.statLabel}>Accomplishments</span>
          <span className={styles.statValue}>{stats === null ? '—' : stats.accomplishments}</span>
        </Link>

        <Link to="/notes" className={styles.statCard}>
          <span className={styles.statLabel}>Notes</span>
          <span className={styles.statValue}>{stats === null ? '—' : stats.notes}</span>
        </Link>

        <Link to="/contacts" className={styles.statCard}>
          <span className={styles.statLabel}>Contacts</span>
          <span className={styles.statValue}>{stats === null ? '—' : stats.contacts}</span>
        </Link>
      </div>

      <FirstRun />

      <div className={styles.globalSearch}>
        <SearchBar
          value={searchValue}
          onChange={handleSearchChange}
          availableTags={allTags}
          placeholder="Search everything..."
        />
        {hasSearch ? (
          <SearchResults
            results={searchQuery.data ?? []}
            loading={searchQuery.isFetching}
          />
        ) : (
          <div className={styles.intro}>
            <p className={styles.introWelcome}>
              {firstName ? `Welcome back, ${firstName}.` : 'Welcome back.'}
            </p>
            <p className={styles.introSlogan}>
              Your career, organized — resumes, applications, accomplishments, and contacts, all in one searchable place.
            </p>
            <IdeaScroller />
          </div>
        )}
      </div>
    </div>
  )
}
