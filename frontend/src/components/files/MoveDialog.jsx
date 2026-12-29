import { useState } from 'react';
import FolderPicker from '@/components/FolderPicker';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { getErrorMessage } from '@/services/api';

/** Choose where to move an item. `item` is null when closed. */
export default function MoveDialog({ item, currentPath, onMove, onClose }) {
  const [error, setError] = useState(null);
  const close = () => {
    setError(null);
    onClose();
  };
  return (
    <Dialog open={item !== null} onOpenChange={(open) => !open && close()}>
      {item && (
        <DialogContent title={`Move “${item.name}”`} className="wrap-anywhere">
          <FolderPicker
            initialPath={currentPath}
            hiddenPath={item.isDirectory ? item.path : undefined}
            unavailable={(path) => path === currentPath && 'It is already in this folder.'}
            selectLabel="Move here"
            cancelLabel="Cancel"
            error={error}
            onNavigate={() => setError(null)}
            onCancel={close}
            onSelect={async (path) => {
              try {
                await onMove(item, path);
                close();
              } catch (err) {
                setError(getErrorMessage(err));
              }
            }}
          />
        </DialogContent>
      )}
    </Dialog>
  );
}
