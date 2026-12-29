// Formats the server can extract (see isArchive in backend/utils/fileUtils.js)
const ARCHIVE_EXTENSIONS = ['.zip', '.tar.gz', '.tgz', '.tar.bz2', '.tar', '.gz'];

/** Address of a folder on the Files page. */
export const folderLink = (path) => (path ? `/files?${new URLSearchParams({ path })}` : '/files');

export function isArchive(filename) {
  const lower = filename.toLowerCase();
  return ARCHIVE_EXTENSIONS.some(ext => lower.endsWith(ext));
}
