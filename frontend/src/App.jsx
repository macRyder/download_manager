import React, { useState } from 'react';
import './App.css';
import DownloadForm from './components/DownloadForm';
import DownloadList from './components/DownloadList';
import { useDownloads } from './hooks/useDownloads';
import { useConnectionStatus } from './hooks/useServerEvents';
import { folderApi, getErrorMessage } from './services/api';

function App() {
  const { downloads, isLoading, loadError, startDownload, cancelDownload, retryDownload, removeDownload } = useDownloads();
  const [currentFolder, setCurrentFolder] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [actionError, setActionError] = useState(null);
  const connection = useConnectionStatus();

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
    <div className="App">
      <header className="App-header" data-modal-open={isModalOpen}>
        <h1>Download Manager</h1>
        <p>Server-side downloader with real-time progress</p>
      </header>

      <div className="container" data-modal-open={isModalOpen}>
        <DownloadForm
          onSubmit={startDownload}
          currentFolder={currentFolder}
          onFolderChange={setCurrentFolder}
          onCreateFolder={createFolder}
          isModalOpen={isModalOpen}
          onModalOpen={setIsModalOpen}
        />

        {connection === 'reconnecting' && (
          <div className="app-notice" role="status">
            Live updates are disconnected. Reconnecting…
          </div>
        )}
        {(actionError || loadError) && (
          <div className="app-notice app-notice-error" role="alert">
            <span>{actionError || `Could not load downloads. ${getErrorMessage(loadError)}`}</span>
            {actionError && (
              <button type="button" onClick={() => setActionError(null)} aria-label="Dismiss">×</button>
            )}
          </div>
        )}

        <DownloadList
          downloads={downloads}
          onCancel={withErrors(cancelDownload)}
          onRetry={withErrors(retryDownload)}
          onRemove={withErrors(removeDownload)}
          isLoading={isLoading}
          isModalOpen={isModalOpen}
        />
      </div>
    </div>
  );
}

export default App;
