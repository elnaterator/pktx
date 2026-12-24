import { useState } from 'react'
import { useAuth, UserButton } from '@clerk/clerk-react'
import { Download, MessageSquare, Upload } from 'lucide-react'
import { ICON_SIZE } from '../../theme'
import { isMonitoringEnabled, openFeedback } from '../../services/monitoring'
import { userMenuAppearance } from '../../theme/clerk'
import { ExportDataDialog } from './ExportDataDialog'
import { ImportDataDialog } from './ImportDataDialog'

export default function UserMenu() {
  const { isSignedIn } = useAuth()
  const [dialog, setDialog] = useState<'export' | 'import' | null>(null)

  if (!isSignedIn) {
    return null
  }

  const close = () => setDialog(null)

  // The dialogs sit beside UserButton: its popover unmounts when an item is clicked.
  return (
    <>
      <UserButton afterSignOutUrl="/" appearance={userMenuAppearance}>
        <UserButton.MenuItems>
          <UserButton.Action
            label="Export my data"
            labelIcon={<Download size={ICON_SIZE.md} />}
            onClick={() => setDialog('export')}
          />
          <UserButton.Action
            label="Import my data"
            labelIcon={<Upload size={ICON_SIZE.md} />}
            onClick={() => setDialog('import')}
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
      {dialog === 'export' && <ExportDataDialog onClose={close} />}
      {dialog === 'import' && <ImportDataDialog onClose={close} />}
    </>
  )
}
