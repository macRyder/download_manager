import { useState } from 'react';
import { storageApi } from '../services/api';
import { useServerEvents } from './useServerEvents';

const CHANGES_SPACE = [
  'connected', 'download_started', 'download_complete', 'download_cancelled', 'extraction_complete',
  'files_changed',
];

/** Free and total disk space, or null until known. Only informative, so errors are ignored. */
export function useStorage() {
  const [storage, setStorage] = useState(null);
  const reload = () => storageApi.get().then(setStorage).catch(() => {});
  useServerEvents((data) => {
    if (!CHANGES_SPACE.includes(data.type)) return;
    reload();
    // The partial file of a cancelled download is deleted a moment later
    if (data.type === 'download_cancelled') setTimeout(reload, 4000);
  });
  return storage;
}
