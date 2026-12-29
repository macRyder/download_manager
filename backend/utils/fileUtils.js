const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const StreamZip = require('node-stream-zip');
const zlib = require('zlib');
const { pipeline } = require('stream/promises');

class FileUtils {
  /**
   * Resolve a user-supplied relative path within basePath and reject escapes.
   * Returns the normalized ABSOLUTE path (lexical containment).
   */
  static resolveWithin(basePath, relativePath = '') {
    const root = path.resolve(basePath);
    const full = path.resolve(root, relativePath || '');
    if (full !== root && !full.startsWith(root + path.sep)) {
      throw new Error('Path is outside the allowed directory');
    }
    return full;
  }

  /**
   * Like resolveWithin, but for paths that must already exist: additionally
   * resolves symlinks and rejects if the real target escapes the real base.
   * Returns the ORIGINAL (non-realpath) full path so operations act on the
   * link itself rather than its target.
   */
  static resolveExistingWithin(basePath, relativePath = '') {
    const full = FileUtils.resolveWithin(basePath, relativePath);
    const root = fs.realpathSync(path.resolve(basePath));
    const realFull = fs.realpathSync(full);
    if (realFull !== root && !realFull.startsWith(root + path.sep)) {
      throw new Error('Path resolves outside the allowed directory');
    }
    return full;
  }

  /**
   * Return a safe single filename: strip path components, separators,
   * dot segments and control characters.
   */
  static sanitizeFilename(name) {
    const raw = String(name || '').trim();
    const base = raw.split(/[\\/]/).pop() || '';
    const cleaned = base.replace(/[\x00-\x1f\x7f]/g, '').replace(/^\.+/, '');
    return cleaned || `download_${Date.now()}`;
  }

  /**
   * Resolve an existing item that is about to be deleted, renamed or moved.
   * The download folder itself (for example ".") is refused.
   */
  static resolveItem(basePath, itemPath) {
    const full = FileUtils.resolveExistingWithin(basePath, itemPath);
    if (full === path.resolve(basePath)) {
      throw new Error('The main download folder cannot be changed');
    }
    return full;
  }

  static getFolderStructure(basePath, relativePath = '') {
    const fullPath = FileUtils.resolveExistingWithin(basePath, relativePath);
    try {
      const items = fs.readdirSync(fullPath, { withFileTypes: true })
        .filter(item => item.isDirectory())
        .map(item => ({
          name: item.name,
          path: path.join(relativePath, item.name)
        }));
      return { folders: items, currentPath: relativePath };
    } catch (error) {
      throw new Error(`Failed to read directory: ${error.message}`);
    }
  }

  static async listDirectory(basePath, relativePath = '') {
    const fullPath = FileUtils.resolveExistingWithin(basePath, relativePath);
    try {
      const entries = await fs.promises.readdir(fullPath, { withFileTypes: true });
      const items = await Promise.all(entries.map(async (entry) => {
        // lstat: a link is described as itself, and a broken one still lists
        const stat = await fs.promises.lstat(path.join(fullPath, entry.name)).catch(() => null);
        const isDirectory = entry.isDirectory();
        return {
          name: entry.name,
          path: path.join(relativePath, entry.name),
          isDirectory,
          size: stat && !isDirectory ? stat.size : null,
          modifiedAt: stat ? stat.mtimeMs : null,
        };
      }));
      items.sort((a, b) => (b.isDirectory - a.isDirectory)
        || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
      return { items, currentPath: relativePath };
    } catch (error) {
      throw new Error(`Failed to read directory: ${error.message}`);
    }
  }

  static createFolder(basePath, folderName, parentPath = '') {
    if (!folderName || /[\\/]/.test(folderName) || folderName === '.' || folderName === '..') {
      throw new Error('Invalid folder name');
    }
    const fullPath = FileUtils.resolveWithin(basePath, path.join(parentPath || '', folderName));
    if (fs.existsSync(fullPath)) {
      throw new Error('Folder already exists');
    }
    fs.mkdirSync(fullPath, { recursive: true });
    return path.join(parentPath || '', folderName);
  }

  static deleteItem(basePath, itemPath) {
    const fullPath = FileUtils.resolveItem(basePath, itemPath);
    if (fs.lstatSync(fullPath).isDirectory()) {
      fs.rmSync(fullPath, { recursive: true, force: true });
    } else {
      fs.unlinkSync(fullPath);
    }
  }

  static renameItem(basePath, itemPath, newName) {
    const baseAbs = path.resolve(basePath);
    const fullPath = FileUtils.resolveItem(baseAbs, itemPath);
    if (!newName || /[\\/]/.test(newName) || newName === '.' || newName === '..') {
      throw new Error('Invalid new name');
    }
    const parentPath = path.dirname(fullPath);
    const parentRel = path.relative(baseAbs, parentPath);
    const newFullPath = FileUtils.resolveWithin(baseAbs, parentRel ? path.join(parentRel, newName) : newName);
    if (fs.existsSync(newFullPath)) {
      throw new Error('An item with this name already exists');
    }
    fs.renameSync(fullPath, newFullPath);
    return parentRel ? path.join(parentRel, newName) : newName;
  }

  static moveItem(basePath, sourcePath, destinationPath) {
    const fullSourcePath = FileUtils.resolveItem(basePath, sourcePath);
    const fullDestPath = FileUtils.resolveWithin(basePath, destinationPath || '');
    const itemName = path.basename(fullSourcePath);
    const finalDestPath = path.join(fullDestPath, itemName);

    if (fullDestPath === fullSourcePath || fullDestPath.startsWith(fullSourcePath + path.sep)) {
      throw new Error('A folder cannot be moved into itself');
    }
    if (!fs.existsSync(fullDestPath) || !fs.statSync(fullDestPath).isDirectory()) {
      throw new Error('Destination folder does not exist');
    }
    if (fs.existsSync(finalDestPath)) {
      throw new Error('An item with this name already exists in destination');
    }
    fs.renameSync(fullSourcePath, finalDestPath);
    return path.join(destinationPath || '', itemName);
  }

  static ensureDirectory(dirPath) {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
  }

  static extractFilename(url) {
    if (!url) return `download_${Date.now()}`;
    let name = '';
    try {
      const parsed = new URL(url);
      const raw = parsed.pathname.split('/').pop() || '';
      if (raw) {
        try { name = decodeURIComponent(raw); } catch { name = raw; }
      }
    } catch {
      const cleaned = String(url).split('#')[0].split('?')[0];
      name = cleaned.split('/').pop() || '';
    }
    return FileUtils.sanitizeFilename(name);
  }

  static isArchive(filename) {
    const lower = filename.toLowerCase();
    return lower.endsWith('.zip') || lower.endsWith('.tar.gz') || lower.endsWith('.tgz')
      || lower.endsWith('.tar.bz2') || lower.endsWith('.tar') || lower.endsWith('.gz');
  }

  /**
   * Prepares extraction metadata without actually extracting.
   * Returns { fullPath, outputDir, baseName, lower } or throws on validation failure.
   */
  static prepareExtraction(basePath, archivePath) {
    const fullPath = FileUtils.resolveExistingWithin(basePath, archivePath);
    const filename = path.basename(archivePath);
    const lower = filename.toLowerCase();

    let baseName = filename;
    if (lower.endsWith('.tar.gz') || lower.endsWith('.tar.bz2')) {
      baseName = filename.slice(0, filename.lastIndexOf('.', filename.lastIndexOf('.') - 1));
    } else if (lower.endsWith('.tgz')) {
      baseName = filename.slice(0, -4);
    } else {
      baseName = filename.slice(0, filename.lastIndexOf('.'));
    }

    const parentDir = path.dirname(fullPath);
    const outputDir = path.join(parentDir, baseName);

    if (fs.existsSync(outputDir)) {
      throw new Error(`Destination folder "${baseName}" already exists`);
    }

    return { fullPath, outputDir, baseName, lower };
  }

  /**
   * Extract archive with progress callback.
   * onProgress(percent, extractedCount, totalCount) called during extraction.
   */
  static async extractArchive(basePath, archivePath, onProgress) {
    const { fullPath, outputDir, baseName, lower } = FileUtils.prepareExtraction(basePath, archivePath);

    fs.mkdirSync(outputDir, { recursive: true });

    try {
      if (lower.endsWith('.zip')) {
        return await FileUtils._extractZip(fullPath, outputDir, onProgress);
      } else if (lower.endsWith('.tar.gz') || lower.endsWith('.tgz')) {
        return await FileUtils._extractTar(fullPath, outputDir, onProgress, 'z');
      } else if (lower.endsWith('.tar.bz2')) {
        return await FileUtils._extractTar(fullPath, outputDir, onProgress, 'j');
      } else if (lower.endsWith('.tar')) {
        return await FileUtils._extractTar(fullPath, outputDir, onProgress);
      } else if (lower.endsWith('.gz')) {
        await FileUtils._extractGz(fullPath, outputDir, baseName);
        if (onProgress) onProgress(100, 1, 1);
        return { outputDir, fileCount: 1 };
      } else {
        throw new Error('Unsupported archive format');
      }
    } catch (err) {
      if (fs.existsSync(outputDir)) {
        fs.rmSync(outputDir, { recursive: true, force: true });
      }
      throw err;
    }
  }

  /** Resolve a zip/tar entry path within outputDir, rejecting zip-slip. */
  static _resolveExtractPath(outputDir, entryName) {
    const root = path.resolve(outputDir);
    const full = path.resolve(root, entryName);
    if (full !== root && !full.startsWith(root + path.sep)) {
      throw new Error('Archive entry escapes the extraction directory');
    }
    return full;
  }

  static async _extractZip(archivePath, outputDir, onProgress) {
    const zip = new StreamZip.async({ file: archivePath });
    try {
      const entries = await zip.entries();
      const totalEntries = Object.keys(entries).length;
      let extracted = 0;

      for (const entry of Object.values(entries)) {
        const dest = FileUtils._resolveExtractPath(outputDir, entry.name);
        if (entry.isDirectory) {
          fs.mkdirSync(dest, { recursive: true });
        } else {
          fs.mkdirSync(path.dirname(dest), { recursive: true });
          await zip.extract(entry, dest);
        }
        extracted++;
        if (onProgress) {
          onProgress(Math.round((extracted / totalEntries) * 100), extracted, totalEntries);
        }
      }
      return { outputDir, fileCount: extracted };
    } finally {
      await zip.close();
    }
  }

  /**
   * Extract with tar in a child process, so a large archive does not block
   * everything else. compression: '' | 'z' (gzip) | 'j' (bzip2).
   */
  static async _extractTar(archivePath, outputDir, onProgress, compression = '') {
    if (onProgress) onProgress(0, 0, 0);
    await new Promise((resolve, reject) => {
      const tar = spawn('tar', [`-x${compression}f`, archivePath, '-C', outputDir], {
        stdio: ['ignore', 'ignore', 'pipe'],
      });
      let stderr = '';
      tar.stderr.on('data', (data) => { stderr = (stderr + data).slice(-500); });
      tar.on('error', reject);
      tar.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(stderr.trim().split('\n').pop() || `tar exited with code ${code}`));
      });
    });
    const items = await fs.promises.readdir(outputDir, { recursive: true });
    if (onProgress) onProgress(100, items.length, items.length);
    return { outputDir, fileCount: items.length };
  }

  static async _extractGz(archivePath, outputDir, baseName) {
    const outputPath = path.join(outputDir, baseName);
    await pipeline(
      fs.createReadStream(archivePath),
      zlib.createGunzip(),
      fs.createWriteStream(outputPath)
    );
  }
}

module.exports = FileUtils;
