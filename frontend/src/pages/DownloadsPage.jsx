import { useState } from 'react';
import { useOutletContext } from 'react-router';
import DownloadForm from '@/components/DownloadForm';
import DownloadList from '@/components/DownloadList';
import Notice from '@/components/Notice';
import PageHeader from '@/components/PageHeader';
import { folderApi, getErrorMessage } from '@/services/api';

export default function DownloadsPage() {
  const { downloads: store, extractions } = useOutletContext();
  const [currentFolder, setCurrentFolder] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [actionError, setActionError] = useState(null);

  // Run a list action and show why it failed, if it does
  const withErrors = (action) => async (id) => {
    setActionError(null);
    try {
      await action(id);
    } catch (error) {
      setActionError(getErrorMessage(error));
    }
  };

  const createFolder = async (folderName, parentPath) => {
    try {
      await folderApi.create(folderName, parentPath);
    } catch (error) {
      console.error('Error creating folder:', error);
      alert('Failed to create folder: ' + getErrorMessage(error));
    }
  };

  return (
    <>
      <PageHeader title="Downloads" />
      <div className="flex flex-col gap-6">
        <DownloadForm
          onSubmit={store.startDownload}
          currentFolder={currentFolder}
          onFolderChange={setCurrentFolder}
          onCreateFolder={createFolder}
          isModalOpen={isModalOpen}
          onModalOpen={setIsModalOpen}
          extractions={extractions}
        />
        {actionError && <Notice onDismiss={() => setActionError(null)}>{actionError}</Notice>}
        {store.loadError && (
          <Notice>Could not load downloads. {getErrorMessage(store.loadError)}</Notice>
        )}
        <DownloadList
          downloads={store.downloads}
          onCancel={withErrors(store.cancelDownload)}
          onRetry={withErrors(store.retryDownload)}
          onRemove={withErrors(store.removeDownload)}
          isLoading={store.isLoading}
          isModalOpen={isModalOpen}
        />
      </div>
    </>
  );
}
