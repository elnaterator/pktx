import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Upload } from 'lucide-react'
import { ICON_SIZE } from '../../theme'
import { useAllTags, useResumeList, useResumeMutations } from '../../hooks/queries'
import { useDebouncedSearch } from '../../hooks/useDebouncedSearch'
import { Button } from '../../components/Button'
import { ImportResumeDialog } from '../../components/ImportResumeDialog'
import { InlineCreateForm } from '../../components/InlineCreateForm'
import { ListPage, NewButton } from '../../components/ListPage'
import { LinkCount, ListRow, ListRowMain, ListRowMeta, ListRowTitle } from '../../components/ListRow'
import { SearchBar } from '../../components/SearchBar'
import { TagList } from '../../components/TagList'
import { useToast } from '../../components/toast'
import { formatDate } from '../../utils/formatDate'
import styles from './ResumeListView.module.css'

export default function ResumeListView() {
  const { search, setSearch, debounced, isFiltered } = useDebouncedSearch()
  const [creating, setCreating] = useState(false)
  const [importing, setImporting] = useState(false)
  const navigate = useNavigate()

  const listQuery = useResumeList({ tags: search.tags, q: debounced.text || undefined })
  const tagsQuery = useAllTags()
  const { create } = useResumeMutations()
  const { success, error } = useToast()

  const allTags = tagsQuery.data ?? []
  // The default version always leads the list.
  const resumes = [...(listQuery.data ?? [])].sort(
    (a, b) => Number(b.is_default) - Number(a.is_default),
  )

  const handleCreateConfirm = async (label: string) => {
    try {
      await create.mutateAsync(label)
      success('Resume version created')
      setCreating(false)
    } catch {
      error('Failed to create resume version')
    }
  }

  return (
    <>
    <ListPage
      title="Resume Versions"
      noun="resume versions"
      testId="resume-list-view"
      action={
        <div className={styles.actions}>
          <Button variant="link" onClick={() => setImporting(true)}>
            <Upload size={ICON_SIZE.sm} aria-hidden="true" />
            Import<span className={styles.wideOnly}> JSON Resume</span>
          </Button>
          <NewButton noun="Version" onClick={() => setCreating(true)} />
        </div>
      }
      createForm={
        creating && (
          <InlineCreateForm
            onConfirm={handleCreateConfirm}
            onCancel={() => setCreating(false)}
            placeholder="e.g. Senior Engineer, Remote-focused..."
            confirmLabel="Create"
          />
        )
      }
      filters={
        <SearchBar
          value={search}
          onChange={setSearch}
          availableTags={allTags}
          placeholder="Search resume versions..."
        />
      }
      query={listQuery}
      items={resumes}
      getKey={(resume) => resume.id}
      isFiltered={isFiltered}
      emptyMessage='No resume versions yet. Click "New Version" to start one, or import a JSON Resume.'
      renderItem={(resume) => (
        <ListRow to={`/resumes/${resume.id}`}>
          <ListRowMain>
            <ListRowTitle>{resume.label}</ListRowTitle>
            {resume.is_default && <span className={styles.defaultBadge}>Default</span>}
          </ListRowMain>
          <TagList tags={resume.tags ?? []} />
          <ListRowMeta>
            <span>
              {resume.app_count} application{resume.app_count !== 1 ? 's' : ''}
            </span>
            <LinkCount count={resume.link_count} />
            <span>Created {formatDate(resume.created_at)}</span>
          </ListRowMeta>
        </ListRow>
      )}
    />
    {importing && (
      <ImportResumeDialog
        onClose={() => setImporting(false)}
        onImported={(resume) => {
          success('Resume imported')
          navigate(`/resumes/${resume.id}`)
        }}
      />
    )}
    </>
  )
}
