const fs = require('fs');
const path = require('path');
const StreamZip = require('node-stream-zip');
const zlib = require('zlib');
const { pipeline } = require('stream/promises');

class FileUtils {
  static getFolderStructure(basePath, relativePath = '') {
    const fullPath = path.join(basePath, relativePath);
    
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

  static listDirectory(basePath, relativePath = '') {
    const fullPath = path.join(basePath, relativePath);
    
    try {
      const items = fs.readdirSync(fullPath, { withFileTypes: true })
        .map(item => ({
          name: item.name,
          path: path.join(relativePath, item.name),
          isDirectory: item.isDirectory()
        }));
      
      return { items, currentPath: relativePath };
    } catch (error) {
      throw new Error(`Failed to read directory: ${error.message}`);
    }
  }

  static createFolder(basePath, folderName, parentPath = '') {
    const fullPath = path.join(basePath, parentPath, folderName);
    
    if (fs.existsSync(fullPath)) {
      throw new Error('Folder already exists');
    }
    
    fs.mkdirSync(fullPath, { recursive: true });
    return path.join(parentPath, folderName);
  }

  static deleteItem(basePath, itemPath) {
    const fullPath = path.join(basePath, itemPath);
    
    if (!fs.existsSync(fullPath)) {
      throw new Error('Item does not exist');
    }

    if (fs.statSync(fullPath).isDirectory()) {
      fs.rmSync(fullPath, { recursive: true, force: true });
    } else {
      fs.unlinkSync(fullPath);
    }
  }

  static renameItem(basePath, itemPath, newName) {
    const fullPath = path.join(basePath, itemPath);
    const parentPath = path.dirname(fullPath);
    const newFullPath = path.join(parentPath, newName);

    if (!fs.existsSync(fullPath)) {
      throw new Error('Item does not exist');
    }

    if (fs.existsSync(newFullPath)) {
      throw new Error('An item with this name already exists');
    }

    fs.renameSync(fullPath, newFullPath);

    const parentRel = path.relative(basePath, parentPath);
    const newRelativePath = parentRel ? path.join(parentRel, newName) : newName;

    return newRelativePath;
  }

  static moveItem(basePath, sourcePath, destinationPath) {
    const fullSourcePath = path.join(basePath, sourcePath);
    const fullDestPath = path.join(basePath, destinationPath);
    const itemName = path.basename(sourcePath);
    const finalDestPath = path.join(fullDestPath, itemName);

    if (!fs.existsSync(fullSourcePath)) {
      throw new Error('Source item does not exist');
    }

    if (!fs.existsSync(fullDestPath) || !fs.statSync(fullDestPath).isDirectory()) {
      throw new Error('Destination folder does not exist');
    }

    if (fs.existsSync(finalDestPath)) {
      throw new Error('An item with this name already exists in destination');
    }

    fs.renameSync(fullSourcePath, finalDestPath);
    
    const newRelativePath = path.join(destinationPath, itemName);
    return newRelativePath;
  }

  static ensureDirectory(dirPath) {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
  }

  static extractFilename(url) {
    if (!url) return `download_${Date.now()}`;

    // Prefer robust URL parsing (handles query strings, fragments, percent-encoding)
    try {
      const parsed = new URL(url);
      const raw = parsed.pathname.split('/').pop() || '';
      if (raw) {
        try {
          return decodeURIComponent(raw);
        } catch {
          return raw;
        }
      }
    } catch {
      // Not a valid absolute URL — fall through to string parsing
    }

    const cleaned = String(url).split('#')[0].split('?')[0];
    const name = cleaned.split('/').pop();
    return name || `download_${Date.now()}`;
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
    const fullPath = path.join(basePath, archivePath);

    if (!fs.existsSync(fullPath)) {
      throw new Error('Archive file does not exist');
    }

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
        return FileUtils._extractTarGz(fullPath, outputDir, onProgress);
      } else if (lower.endsWith('.tar.bz2')) {
        return FileUtils._extractTarBz2(fullPath, outputDir, onProgress);
      } else if (lower.endsWith('.tar')) {
        return FileUtils._extractTar(fullPath, outputDir, onProgress);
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

  static async _extractZip(archivePath, outputDir, onProgress) {
    const zip = new StreamZip.async({ file: archivePath });
    try {
      const entries = await zip.entries();
      const totalEntries = Object.keys(entries).length;
      let extracted = 0;

      // Extract entry by entry so we can report progress
      for (const entry of Object.values(entries)) {
        if (entry.isDirectory) {
          fs.mkdirSync(path.join(outputDir, entry.name), { recursive: true });
        } else {
          const entryDir = path.dirname(path.join(outputDir, entry.name));
          fs.mkdirSync(entryDir, { recursive: true });
          await zip.extract(entry, path.join(outputDir, entry.name));
        }
        extracted++;
        if (onProgress) {
          const percent = Math.round((extracted / totalEntries) * 100);
          onProgress(percent, extracted, totalEntries);
        }
      }
      return { outputDir, fileCount: extracted };
    } finally {
      await zip.close();
    }
  }

  static _extractTarGz(archivePath, outputDir, onProgress) {
    const { execSync } = require('child_process');
    if (onProgress) onProgress(0, 0, 0);
    execSync(`tar -xzf "${archivePath}" -C "${outputDir}"`, { timeout: 300000 });
    const items = fs.readdirSync(outputDir, { recursive: true });
    if (onProgress) onProgress(100, items.length, items.length);
    return { outputDir, fileCount: items.length };
  }

  static _extractTarBz2(archivePath, outputDir, onProgress) {
    const { execSync } = require('child_process');
    if (onProgress) onProgress(0, 0, 0);
    execSync(`tar -xjf "${archivePath}" -C "${outputDir}"`, { timeout: 300000 });
    const items = fs.readdirSync(outputDir, { recursive: true });
    if (onProgress) onProgress(100, items.length, items.length);
    return { outputDir, fileCount: items.length };
  }

  static _extractTar(archivePath, outputDir, onProgress) {
    const { execSync } = require('child_process');
    if (onProgress) onProgress(0, 0, 0);
    execSync(`tar -xf "${archivePath}" -C "${outputDir}"`, { timeout: 300000 });
    const items = fs.readdirSync(outputDir, { recursive: true });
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
