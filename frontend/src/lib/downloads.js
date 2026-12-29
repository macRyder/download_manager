const ACTIVE = ['downloading', 'retrying', 'queued'];

export const isActive = (download) => ACTIVE.includes(download.status);

export const FILTERS = [
  { id: 'all', label: 'All', matches: () => true },
  { id: 'active', label: 'Active', matches: isActive },
  { id: 'done', label: 'Done', matches: (d) => d.status === 'completed' },
  { id: 'failed', label: 'Failed', matches: (d) => d.status === 'failed' },
];

/** Active downloads first (running before waiting), then newest first. */
export function sortDownloads(downloads) {
  const rank = (d) => (isActive(d) ? ACTIVE.indexOf(d.status) : ACTIVE.length);
  return [...downloads].sort((a, b) => rank(a) - rank(b) || (b.startTime || 0) - (a.startTime || 0));
}

export function matchesSearch(download, query) {
  const text = [download.name, download.filename, download.folder, download.url].join('\n').toLowerCase();
  return query.toLowerCase().split(/\s+/).every(word => text.includes(word));
}

/** aria2c's "1.2GiB" or "8.0MiB/s" -> "1.2 GB", "8.0 MB/s"; '' when unknown. */
export function formatAria2Size(size) {
  const match = /^([\d.]+)([KMGT]?)i?B(\/s)?$/.exec(size || '');
  return match ? `${match[1]} ${match[2]}B${match[3] || ''}` : '';
}

/** aria2c's "1h19m12s" -> "1h 19m left": the two largest units are enough. */
export function formatEta(eta) {
  const parts = (eta || '').match(/\d+[dhms]/g);
  return parts ? `${parts.slice(0, 2).join(' ')} left` : '';
}
