import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { ImportDataDialog } from '../../components/UserMenu/ImportDataDialog'
import * as api from '../../services/api'
import {
  ApiClientError,
  EXPORT_RESOURCES,
  type ExportResource,
  type ImportPreview,
  type MergeCounts,
} from '../../types'
import { countEach, MAX_IMPORT_BYTES } from '../../utils/dataExport'
import { renderWithQuery } from '../test-utils'

vi.mock('../../services/api')

type Counts = Partial<Record<ExportResource, number>>

const counts = (c: Counts = {}) => countEach((r) => c[r] ?? 0)

const exportJson = (c: Counts) =>
  JSON.stringify({
    schema_version: 20,
    exported_at: '2026-07-31T12:00:00Z',
    ...Object.fromEntries(EXPORT_RESOURCES.map((r) => [r, Array(c[r] ?? 0).fill({})])),
  })

const fileOf = (text: string, name = 'backup.json') =>
  Object.assign(new File([text], name, { type: 'application/json' }), { text: async () => text })

const previewOf = (
  current: Counts,
  merge: Partial<Record<ExportResource, Partial<MergeCounts>>>
): ImportPreview => ({
  current: counts(current),
  merge: Object.fromEntries(
    EXPORT_RESOURCES.map((r) => [r, { new: 0, identical: 0, different: 0, ...merge[r] }])
  ) as ImportPreview['merge'],
})

const JSON_FILE = exportJson({ resumes: 1, notes: 3 })
const MIXED = previewOf(
  { resumes: 1, notes: 4 },
  { resumes: { identical: 1 }, notes: { new: 1, identical: 1, different: 1 } }
)

const onClose = vi.fn()

function setup() {
  const result = renderWithQuery(
    <MemoryRouter initialEntries={['/notes/1']}>
      <Routes>
        <Route path="/" element={<p>Home page</p>} />
        <Route path="*" element={<ImportDataDialog onClose={onClose} />} />
      </Routes>
    </MemoryRouter>
  )
  return { user: userEvent.setup(), ...result }
}

const input = () => screen.getByLabelText('pktx export file')

describe('ImportDataDialog', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(api.previewImport).mockResolvedValue(MIXED)
    vi.mocked(api.importData).mockResolvedValue({
      mode: 'merge',
      added: counts({ notes: 2 }),
      skipped: counts({ resumes: 1, notes: 1 }),
      deleted: counts(),
      default_resume_id: 1,
    })
  })

  it.each([
    ['nope', /not valid JSON/],
    ['{"basics":{}}', /Import it from the Resumes page/],
    ['{"a":1}', /not a pktx export/],
    ['{"schema_version":20}', /incomplete/],
    [exportJson({}), /empty/],
  ])('explains why %s cannot be imported', async (text, message) => {
    const { user } = setup()
    await user.upload(input(), fileOf(text))
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.getByRole('button', { name: 'Import' })).toBeDisabled()
    expect(api.previewImport).not.toHaveBeenCalled()
  })

  it('takes focus on open, so Escape closes it', async () => {
    const { user } = setup()
    expect(screen.getByRole('button', { name: 'Choose file' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalled()
  })

  it('refuses a file over the size limit', async () => {
    const { user } = setup()
    const file = fileOf(JSON_FILE)
    Object.defineProperty(file, 'size', { value: MAX_IMPORT_BYTES + 1 })
    await user.upload(input(), file)
    expect(await screen.findByText(/The limit is 4 MB/)).toBeInTheDocument()
  })

  it('shows the comparison and merges', async () => {
    const { user } = setup()
    await user.upload(input(), fileOf(JSON_FILE))

    expect(await screen.findByRole('row', { name: 'Notes 3 1 1 1' })).toBeInTheDocument()
    expect(screen.getByText(/backup.json · exported/)).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Merge with my data/ })).toBeChecked()
    expect(screen.getByText(/1 item differs from yours/)).toBeInTheDocument()
    expect(api.importData).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Import' }))

    expect(api.importData).toHaveBeenCalledWith(JSON_FILE, 'merge')
    expect(await screen.findByText('Imported 2 items, skipped 2 already here')).toBeInTheDocument()
    expect(onClose).toHaveBeenCalled()
  })

  it('has nothing to merge when everything is here, but can still overwrite', async () => {
    vi.mocked(api.previewImport).mockResolvedValue(
      previewOf({ notes: 3 }, { notes: { identical: 3 } })
    )
    const { user } = setup()
    await user.upload(input(), fileOf(JSON_FILE))
    expect(await screen.findByText(/Everything in this file is already here/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import' })).toBeDisabled()

    await user.click(screen.getByRole('radio', { name: /Overwrite my data/ }))
    expect(screen.getByRole('button', { name: 'Overwrite my data' })).toBeEnabled()
  })

  it('overwrites only after a confirm, and cancel keeps the choices', async () => {
    const { user } = setup()
    await user.upload(input(), fileOf(JSON_FILE))
    await user.click(await screen.findByRole('radio', { name: /Overwrite my data/ }))
    expect(screen.getByRole('row', { name: 'Notes 3 4' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Overwrite my data' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent(
      /deletes the 5 items you have now and loads 4 items from backup.json/
    )
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(api.importData).not.toHaveBeenCalled()
    expect(screen.getByRole('radio', { name: /Overwrite my data/ })).toBeChecked()
    expect(screen.getByText(/backup.json/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Overwrite my data' }))
    await user.click(screen.getByRole('button', { name: 'Overwrite my data' }))
    expect(api.importData).toHaveBeenCalledWith(JSON_FILE, 'overwrite')
    // The page underneath may show something that was just deleted.
    expect(await screen.findByText('Home page')).toBeInTheDocument()
  })

  it('offers a backup before overwriting', async () => {
    const blob = new Blob(['{}'])
    vi.mocked(api.fetchDataExport).mockResolvedValue({ blob, filename: 'now.json' })
    const { user } = setup()
    await user.upload(input(), fileOf(JSON_FILE))
    await user.click(await screen.findByRole('radio', { name: /Overwrite my data/ }))
    await user.click(screen.getByRole('button', { name: 'Download a backup first' }))
    await waitFor(() => expect(api.saveBlob).toHaveBeenCalledWith(blob, 'now.json'))
  })

  it('says nothing changed only when the server rejected the file', async () => {
    vi.mocked(api.importData).mockRejectedValueOnce(new ApiClientError('Note 1: bad', 422, ''))
    const { user } = setup()
    await user.upload(input(), fileOf(JSON_FILE))
    await user.click(await screen.findByRole('button', { name: 'Import' }))
    expect(await screen.findByText('Note 1: bad. Nothing was changed.')).toBeInTheDocument()

    vi.mocked(api.importData).mockRejectedValueOnce(new ApiClientError('Network error.', 0, ''))
    await user.click(screen.getByRole('button', { name: 'Import' }))
    expect(await screen.findByText(/the import may have finished/)).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('can retry a failed preview', async () => {
    vi.mocked(api.previewImport).mockRejectedValueOnce(new ApiClientError('Too old', 422, ''))
    const { user } = setup()
    await user.upload(input(), fileOf(JSON_FILE))
    expect(await screen.findByText('Too old')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Import' })).toBeEnabled())
  })
})
