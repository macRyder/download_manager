import React, { useState } from 'react';
import { Folder } from 'lucide-react';
import FolderPickerModal from './FolderPickerModal';
import { getErrorMessage } from '../services/api';

function DownloadForm({ onSubmit, currentFolder, onFolderChange, onCreateFolder, isModalOpen, onModalOpen, extractions }) {
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [connections, setConnections] = useState(4);

  const [error, setError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!url.trim() || isSubmitting) return;
    setError(null);
    setIsSubmitting(true);
    try {
      await onSubmit(url.trim(), currentFolder, connections, name);
      setUrl('');
      setName('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <div className="download-form" data-disabled={isModalOpen}>
        <h2>Add Download</h2>
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="download-url">Download URL:</label>
            <input
              id="download-url"
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com/file.zip"
              required
              disabled={isModalOpen}
            />
          </div>
          
          <div className="form-group">
            <label htmlFor="download-name">Display Name (Optional):</label>
            <input
              id="download-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., My Important File"
              disabled={isModalOpen}
            />
            <small>Leave empty to use filename from URL</small>
          </div>
          
          <div className="form-group">
            <label htmlFor="download-connections">Connections:</label>
            <input
              id="download-connections"
              type="number"
              value={connections}
              onChange={(e) => setConnections(parseInt(e.target.value))}
              min="1"
              max="16"
              disabled={isModalOpen}
            />
            <small>More connections = faster download (if supported by server)</small>
          </div>
          
          <div className="form-group">
            <span className="mb-2 block font-semibold text-muted-foreground">Save to:</span>
            <div className="save-to-section">
              <div className="current-folder-path">
                <Folder className="folder-icon size-5" aria-hidden="true" />
                <span className="folder-path">{currentFolder || '(Root)'}</span>
              </div>
              <button 
                type="button"
                className="btn-secondary btn-change-folder"
                onClick={() => onModalOpen(true)}
                disabled={isModalOpen}
              >
                Browse...
              </button>
            </div>
          </div>
          
          {error && <div className="download-error" role="alert">{error}</div>}

          <button type="submit" className="btn-primary btn-submit" disabled={isModalOpen || isSubmitting}>
            {isSubmitting ? 'Starting…' : 'Start Download'}
          </button>
        </form>
      </div>

      <FolderPickerModal
        isOpen={isModalOpen}
        onClose={() => onModalOpen(false)}
        onSelectFolder={onFolderChange}
        currentFolder={currentFolder}
        onCreateFolder={onCreateFolder}
        {...extractions}
      />
    </>
  );
}

export default DownloadForm;
