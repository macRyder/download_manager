import React, { useState, useEffect, useCallback } from 'react';
import { Check, CircleCheck, CircleX, File, FileArchive, Folder, FolderInput, LoaderCircle, Pencil, Trash2, X } from 'lucide-react';
import { useServerEvents } from '../hooks/useServerEvents';
import { isArchive } from '../lib/files';
import { folderApi, getErrorMessage } from '../services/api';

function FolderPickerModal({ isOpen, onClose, onSelectFolder, currentFolder, onCreateFolder, extractions, dismissExtraction, clearFinishedExtractions }) {
  const [activeTab, setActiveTab] = useState('files');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [renaming, setRenaming] = useState(null);
  const [newName, setNewName] = useState('');
  const [selectedForMove, setSelectedForMove] = useState(null);
  const [moveMode, setMoveMode] = useState(false);
  const [notification, setNotification] = useState(null);

  const loadContents = useCallback(async () => {
    setLoading(true);
    try {
      const data = await folderApi.list(currentFolder);
      setItems(data.items);
    } catch (error) {
      console.error('Error loading contents:', error);
    } finally {
      setLoading(false);
    }
  }, [currentFolder]);

  useEffect(() => {
    if (isOpen) {
      loadContents();
    }
  }, [loadContents, isOpen]);

  // Lock body scroll while the modal is open
  useEffect(() => {
    if (!isOpen) return;
    const original = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = original;
    };
  }, [isOpen]);

  useServerEvents((data) => {
    if (data.type === 'extraction_started') {
      setActiveTab('extractions');
    } else if (data.type === 'extraction_complete') {
      setNotification({ type: 'success', message: `"${data.filename}" extracted successfully (${data.fileCount} files)` });
      setTimeout(() => setNotification(null), 5000);
      if (isOpen) loadContents();
    } else if (data.type === 'extraction_failed') {
      setNotification({ type: 'error', message: `Failed to extract "${data.filename}": ${data.error}` });
      setTimeout(() => setNotification(null), 8000);
    }
  });

  const navigateIntoFolder = (folderPath) => {
    onSelectFolder(folderPath);
  };

  const handleSelectCurrentFolder = (e) => {
    e.preventDefault();
    onClose();
  };

  const handleCreateFolder = async (e) => {
    e.preventDefault();
    if (newFolderName.trim()) {
      await onCreateFolder(newFolderName, currentFolder);
      setNewFolderName('');
      setShowCreateForm(false);
      loadContents();
    }
  };

  const deleteItem = async (itemPath) => {
    if (!window.confirm('Are you sure you want to delete this item?')) return;
    try {
      await folderApi.deleteItem(itemPath);
      loadContents();
    } catch (error) {
      alert('Error deleting item: ' + getErrorMessage(error));
    }
  };

  const startRename = (item) => {
    setRenaming(item.path);
    setNewName(item.name);
  };

  const confirmRename = async () => {
    if (!newName.trim()) {
      alert('Please enter a valid name');
      return;
    }
    try {
      await folderApi.rename(renaming, newName);
      setRenaming(null);
      loadContents();
    } catch (error) {
      alert('Error renaming item: ' + getErrorMessage(error));
    }
  };

  const startMove = (item) => {
    setSelectedForMove(item);
    setMoveMode(true);
  };

  const confirmMove = async (destinationPath) => {
    if (!selectedForMove) return;
    try {
      await folderApi.move(selectedForMove.path, destinationPath || '');
      setSelectedForMove(null);
      setMoveMode(false);
      loadContents();
    } catch (error) {
      alert('Error moving item: ' + getErrorMessage(error));
    }
  };

  const handleMoveHere = () => {
    if (!selectedForMove) return;
    confirmMove(currentFolder || '');
  };

  const extractArchive = async (item) => {
    try {
      await folderApi.extract(item.path);
      // SSE events will handle the rest
    } catch (error) {
      alert('Error starting extraction: ' + getErrorMessage(error));
    }
  };

  const getBreadcrumbs = () => {
    const parts = currentFolder.split('/').filter(Boolean);
    const breadcrumbs = [{ name: 'Root', path: '' }];
    let fullPath = '';
    parts.forEach(part => {
      fullPath = fullPath ? `${fullPath}/${part}` : part;
      breadcrumbs.push({ name: part, path: fullPath });
    });
    return breadcrumbs;
  };

  const getIcon = (item) => {
    if (item.isDirectory) return <Folder className="size-5 text-primary" aria-hidden="true" />;
    if (isArchive(item.name)) return <FileArchive className="size-5" aria-hidden="true" />;
    return <File className="size-5" aria-hidden="true" />;
  };

  const activeExtractionCount = extractions.filter(e => e.status === 'extracting').length;
  const isExtracting = (itemPath) => extractions.some(e => e.itemPath === itemPath && e.status === 'extracting');

  if (!isOpen) return null;

  const breadcrumbs = getBreadcrumbs();

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="folder-picker-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="picker-header">
          <h2>Manage & Select Folder</h2>
          <button className="close-btn" onClick={onClose} aria-label="Close">&times;</button>
        </div>

        {/* Notification banner */}
        {notification && (
          <div className={`notification-banner notification-${notification.type}`}>
            <span>{notification.message}</span>
            <button className="notification-dismiss" onClick={() => setNotification(null)}>&times;</button>
          </div>
        )}

        {/* Horizontal tabs */}
        <div className="picker-tabs">
          <button
            className={`picker-tab ${activeTab === 'files' ? 'active' : ''}`}
            onClick={() => setActiveTab('files')}
          >
            Files
          </button>
          <button
            className={`picker-tab ${activeTab === 'extractions' ? 'active' : ''}`}
            onClick={() => setActiveTab('extractions')}
          >
            Extractions{activeExtractionCount > 0 && ` (${activeExtractionCount})`}
          </button>
        </div>

        {/* FILES TAB */}
        {activeTab === 'files' && (
          <>
            <div className="breadcrumb-section">
              {breadcrumbs.map((crumb, idx) => (
                <React.Fragment key={idx}>
                  {idx > 0 && <span className="breadcrumb-sep">/</span>}
                  <button
                    className={`breadcrumb-btn ${idx === breadcrumbs.length - 1 ? 'active' : ''}`}
                    onClick={() => onSelectFolder(crumb.path)}
                  >
                    {crumb.name}
                  </button>
                </React.Fragment>
              ))}
            </div>

            {moveMode && selectedForMove && (
              <div className="move-mode-banner">
                <p>Moving: <strong>{selectedForMove.name}</strong></p>
                <button className="btn-action btn-move-dest" onClick={handleMoveHere}>
                  Move to Current Folder
                </button>
                <button className="btn-action btn-cancel" onClick={() => { setMoveMode(false); setSelectedForMove(null); }}>
                  Cancel
                </button>
              </div>
            )}

            <div className="picker-body">
              {loading ? (
                <p className="loading">Loading...</p>
              ) : (
                <>
                  {items.length === 0 ? (
                    <p className="no-folders">This folder is empty</p>
                  ) : (
                    <div className="item-list">
                      {items.map(item => (
                        <div
                          key={item.path}
                          className={`item-card ${item.isDirectory ? 'folder-item' : 'file-item'}`}
                          onClick={() => item.isDirectory && !renaming && navigateIntoFolder(item.path)}
                        >
                          <div className="item-info">
                            <span className="item-icon">{getIcon(item)}</span>
                            {renaming === item.path ? (
                              <div className="rename-input" onClick={(e) => e.stopPropagation()}>
                                <input
                                  type="text"
                                  value={newName}
                                  onChange={(e) => setNewName(e.target.value)}
                                  autoFocus
                                />
                                <button className="btn-confirm" onClick={confirmRename} aria-label="Save name"><Check className="size-4" aria-hidden="true" /></button>
                                <button className="btn-cancel" onClick={() => setRenaming(null)} aria-label="Cancel rename"><X className="size-4" aria-hidden="true" /></button>
                              </div>
                            ) : (
                              <span className="item-name">{item.name}</span>
                            )}
                          </div>

                          <div className="item-actions" onClick={(e) => e.stopPropagation()}>
                            {moveMode && selectedForMove?.path !== item.path && item.isDirectory ? (
                              <button className="btn-action btn-move-dest" onClick={() => confirmMove(item.path)}>
                                Move Here
                              </button>
                            ) : (
                              <>
                                {!item.isDirectory && isArchive(item.name) && (
                                  <button
                                    className="btn-action btn-extract"
                                    onClick={() => extractArchive(item)}
                                    disabled={moveMode || isExtracting(item.path)}
                                    title="Extract archive"
                                  >
                                    {isExtracting(item.path) ? '...' : 'Extract'}
                                  </button>
                                )}
                                <button className="btn-action btn-rename" onClick={() => startRename(item)} disabled={moveMode} title="Rename" aria-label={`Rename ${item.name}`}>
                                  <Pencil className="size-4" aria-hidden="true" />
                                </button>
                                <button className="btn-action btn-move" onClick={() => startMove(item)} disabled={moveMode} title="Move" aria-label={`Move ${item.name}`}>
                                  <FolderInput className="size-4" aria-hidden="true" />
                                </button>
                                <button className="btn-action btn-delete" onClick={() => deleteItem(item.path)} disabled={moveMode} title="Delete" aria-label={`Delete ${item.name}`}>
                                  <Trash2 className="size-4" aria-hidden="true" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="picker-section">
              {!showCreateForm ? (
                <button className="btn-secondary" onClick={() => setShowCreateForm(true)}>
                  + New Folder
                </button>
              ) : (
                <form onSubmit={handleCreateFolder} className="create-form">
                  <input
                    type="text"
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    placeholder="Folder name"
                    autoFocus
                  />
                  <button type="submit" className="btn-primary">Create</button>
                  <button type="button" className="btn-secondary" onClick={() => { setShowCreateForm(false); setNewFolderName(''); }}>
                    Cancel
                  </button>
                </form>
              )}
            </div>
          </>
        )}

        {/* EXTRACTIONS TAB */}
        {activeTab === 'extractions' && (
          <div className="picker-body extractions-panel">
            {extractions.length === 0 ? (
              <p className="no-folders">No extractions yet</p>
            ) : (
              <>
                {extractions.some(e => e.status !== 'extracting') && (
                  <div className="extractions-header">
                    <button className="btn-clear-extractions" onClick={clearFinishedExtractions}>
                      Clear completed
                    </button>
                  </div>
                )}
                <div className="extraction-list">
                  {extractions.map(ext => (
                    <div key={ext.id} className={`extraction-card extraction-${ext.status}`}>
                      <div className="extraction-info">
                        <span className="extraction-icon">
                          {ext.status === 'extracting' && <LoaderCircle className="size-5 animate-spin text-primary" aria-hidden="true" />}
                          {ext.status === 'complete' && <CircleCheck className="size-5 text-success" aria-hidden="true" />}
                          {ext.status === 'failed' && <CircleX className="size-5 text-destructive" aria-hidden="true" />}
                        </span>
                        <div className="extraction-details">
                          <span className="extraction-filename">{ext.filename}</span>
                          <span className="extraction-status-text">
                            {ext.status === 'extracting' && ext.total > 0 && `Extracting ${ext.extracted}/${ext.total} files...`}
                            {ext.status === 'extracting' && ext.total === 0 && 'Extracting...'}
                            {ext.status === 'complete' && `Done — ${ext.fileCount} files extracted`}
                            {ext.status === 'failed' && `Failed: ${ext.error}`}
                          </span>
                        </div>
                      </div>

                      {ext.status === 'extracting' && (
                        <div className="extraction-progress-bar">
                          <div
                            className="extraction-progress-fill"
                            style={{ width: `${ext.percent}%` }}
                          />
                        </div>
                      )}

                      {ext.status !== 'extracting' && (
                        <button
                          className="extraction-dismiss"
                          onClick={() => dismissExtraction(ext.id)}
                          title="Dismiss"
                        >
                          &times;
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        <div className="picker-footer">
          <button className="btn-secondary" onClick={onClose}>
            Close
          </button>
          <button className="btn-primary" onClick={handleSelectCurrentFolder}>
            Save to "{currentFolder || 'Root'}"
          </button>
        </div>
      </div>
    </div>
  );
}

export default FolderPickerModal;
