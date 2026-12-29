import { useState } from 'react';
import { folderApi } from '../services/api';
import { useServerEvents } from './useServerEvents';

const upsert = (list, item) =>
  (list.some(e => e.id === item.id) ? list.map(e => (e.id === item.id ? item : e)) : [...list, item]);

/** Archive extractions that are running, or ended while the app was open. */
export function useExtractions() {
  const [extractions, setExtractions] = useState([]);

  // After a (re)connect: pick up running ones, and learn how the ones we were
  // following ended while disconnected
  const reload = async () => {
    const onServer = await folderApi.getExtractions();
    setExtractions(prev => {
      const known = prev.map(e => onServer.find(s => s.id === e.id)
        || (e.status === 'extracting' ? { ...e, status: 'failed', error: 'Interrupted. Check the folder before trying again.' } : e));
      const added = onServer.filter(s => s.status === 'extracting' && !prev.some(e => e.id === s.id));
      return [...known, ...added];
    });
  };

  useServerEvents((data) => {
    if (data.type === 'connected') reload().catch(() => {}); // tried again on the next reconnect
    else if (data.extraction) setExtractions(prev => upsert(prev, data.extraction));
  });

  return {
    extractions,
    clearFinished: () => setExtractions(prev => prev.filter(e => e.status === 'extracting')),
  };
}
