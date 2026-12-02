import { useState } from 'react'
import { useAuth, UserButton } from '@clerk/clerk-react'
import { Download, MessageSquare } from 'lucide-react'
import { ICON_SIZE } from '../../theme'
import { fetchDataExport, saveBlob } from '../../services/api'
import { useToast } from '../toast'
import { isMonitoringEnabled, openFeedback } from '../../services/monitoring'
import { userMenuAppearance } from '../../theme/clerk'

export default function UserMenu() {
  const { isSignedIn } = useAuth()
  const toast = useToast()
  const [exporting, setExporting] = useState(false)

  if (!isSignedIn) {
    return null
  }

  const handleExport = async () => {
    if (exporting) return
    setExporting(true)
    try {
      const { blob, filename } = await fetchDataExport()
      saveBlob(blob, filename)
      toast.success('Export downloaded')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Export failed')
    } finally {
      setExporting(false)
    }
  }

  return (
    <UserButton afterSignOutUrl="/" appearance={userMenuAppearance}>
      <UserButton.MenuItems>
        <UserButton.Action
          label={exporting ? 'Exporting…' : 'Export my data'}
          labelIcon={<Download size={ICON_SIZE.md} />}
          onClick={handleExport}
        />
        {isMonitoringEnabled() && (
          <UserButton.Action
            label="Send feedback"
            labelIcon={<MessageSquare size={ICON_SIZE.md} />}
            onClick={() => void openFeedback()}
          />
        )}
      </UserButton.MenuItems>
    </UserButton>
  )
}
