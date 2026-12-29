// Formats the server can extract (see isArchive in backend/utils/fileUtils.js)
const ARCHIVE_EXTENSIONS = ['.zip', '.tar.gz', '.tgz', '.tar.bz2', '.tar', '.gz'];

export function isArchive(filename) {
  const lower = filename.toLowerCase();
  return ARCHIVE_EXTENSIONS.some(ext => lower.endsWith(ext));
}
