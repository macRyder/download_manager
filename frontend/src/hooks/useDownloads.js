import { useState, useEffect, useCallback, useRef } from 'react';
import { downloadApi } from '../services/api';
import { useServerEvents } from './useServerEvents';

const FINISHED = ['completed', 'failed', 'cancelled'];

// Older versions cached the list here, which kept showing downloads the server
// no longer knew about.
localStorage.removeItem('dm_downloads');

/** Update a download in place, or add it at the top (the list is newest first). */
function upsert(list, download) {
  return list.some(d => d.id === download.id)
    ? list.map(d => (d.id === download.id ? { ...d, ...download } : d))
    : [download, ...list];
}

function applyEvent(list, data) {
  const { type, ...fields } = data;
  const patch = (changes) =>
    list.map(d => (d.id === data.id ? { ...d, ...changes } : d));

  switch (type) {
    case 'download_queued':
    case 'download_started':
    case 'download_complete':
      return upsert(list, data.download);
    case 'download_progress':
      return patch({ ...fields, status: 'downloading' });
    case 'download_retrying':
      return patch({ ...fields, status: 'retrying' });
    case 'download_cancelled':
      return patch({ status: 'cancelled', error: null });
    case 'download_removed':
      return list.filter(d => d.id !== data.id);
    case 'history_cleared':
      return list.filter(d => !FINISHED.includes(d.status));
    default:
      return list;
  }
}

export function useDownloads() {
  const [downloads, setDownloads] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  // Events that arrive while the list is loading, to replay on top of it
  const pendingEvents = useRef(null);

  const reload = useCallback(async () => {
    const pending = [];
    pendingEvents.current = pending;
    try {
      const list = await downloadApi.getAll();
      if (pendingEvents.current !== pending) return; // a newer reload took over
      setDownloads(pending.reduce(applyEvent, list));
      setLoadError(null);
    } catch (err) {
      if (pendingEvents.current === pending) setLoadError(err);
    } finally {
      if (pendingEvents.current === pending) {
        pendingEvents.current = null;
        setIsLoading(false);
      }
    }
  }, []);

  // Do not make the list wait for the live connection
  useEffect(() => {
    reload();
  }, [reload]);

  useServerEvents((data) => {
    if (data.type === 'connected') {
      reload();
      return;
    }
    pendingEvents.current?.push(data);
    setDownloads(prev => applyEvent(prev, data));
  });

  return {
    downloads,
    isLoading,
    loadError,
    reload,
    startDownload: downloadApi.start,
    cancelDownload: downloadApi.cancel,
    retryDownload: downloadApi.retry,
    removeDownload: downloadApi.removeFromHistory,
    clearFinished: downloadApi.clearHistory,
  };
}
