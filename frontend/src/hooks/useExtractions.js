import { useState } from 'react';
import { useServerEvents } from './useServerEvents';

/** Archive extractions seen since the page was opened. */
export function useExtractions() {
  const [extractions, setExtractions] = useState([]);

  const update = (id, changes) =>
    setExtractions(prev => prev.map(e => (e.id === id ? { ...e, ...changes } : e)));

  useServerEvents((data) => {
    switch (data.type) {
      case 'extraction_started':
        setExtractions(prev => [...prev, {
          id: data.extractionId,
          filename: data.filename,
          itemPath: data.itemPath,
          status: 'extracting',
          percent: 0,
          extracted: 0,
          total: 0,
        }]);
        break;
      case 'extraction_progress':
        update(data.extractionId, {
          percent: data.percent, extracted: data.extracted, total: data.total,
        });
        break;
      case 'extraction_complete':
        update(data.extractionId, { status: 'complete', percent: 100, fileCount: data.fileCount });
        break;
      case 'extraction_failed':
        update(data.extractionId, { status: 'failed', error: data.error });
        break;
    }
  });

  return {
    extractions,
    dismissExtraction: (id) => setExtractions(prev => prev.filter(e => e.id !== id)),
    clearFinishedExtractions: () =>
      setExtractions(prev => prev.filter(e => e.status === 'extracting')),
  };
}
