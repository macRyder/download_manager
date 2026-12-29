const { spawn } = require('child_process');
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const fs = require('fs');
const FileUtils = require('../utils/fileUtils');

// aria2c exit codes worth explaining (see EXIT STATUS in its manual)
const ARIA2_ERRORS = {
  2: 'The server took too long to respond',
  3: 'File not found on the server',
  5: 'The download was too slow',
  6: 'Network problem while downloading',
  8: 'The server does not support resuming this download',
  9: 'Not enough disk space',
  15: 'Could not open the file for writing',
  16: 'Could not create the file',
  17: 'Could not write to disk',
  18: 'Could not create the folder',
  19: 'Could not find the server (DNS lookup failed)',
  22: 'The server refused the request or returned an error',
  23: 'Too many redirects',
  24: 'The server requires a login',
};

class DownloadManager {
  constructor(baseDir, sseService, config, databaseService, logger, folderPolicy = null) {
    this.baseDir = baseDir;
    this.sse = sseService;
    this.config = config;
    this.db = databaseService;
    this.logger = logger;
    this.folderPolicy = folderPolicy;
    // Unfinished downloads only. Finished ones live in the database.
    this.downloads = new Map();
    // Cancelled while queued: the worker must skip these if it still gets the job
    this.cancelledIds = new Set();
    this.shuttingDown = false;
    this.queueService = null;   // set via setQueueService after init
  }

  setQueueService(queueService) {
    this.queueService = queueService;
  }

  /**
   * Validate a download URL. Returns an error string, or null if valid.
   * Enforces http/https only, rejects control characters, and blocks
   * private/loopback/link-local/reserved hosts (SSRF guard).
   */
  static validateUrl(url) {
    if (typeof url !== 'string' || !url.trim()) return 'URL is required';
    if (/[\r\n\x00-\x1f]/.test(url)) return 'URL contains invalid characters';
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return 'Invalid URL';
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return 'Only http/https URLs are allowed';
    }
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (DownloadManager.isPrivateHost(host)) {
      return 'URL host is not allowed';
    }
    return null;
  }

  static isPrivateHost(host) {
    if (!host) return true;
    if (host === 'localhost' || host.endsWith('.localhost')) return true;
    if (host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.home.arpa') || host.endsWith('.lan')) return true;

    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
      const [a, b] = host.split('.').map(Number);
      if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
      if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
      if (a === 169 && b === 254) return true;           // link-local
      if (a === 172 && b >= 16 && b <= 31) return true;  // private
      if (a === 192 && b === 168) return true;           // private
    }

    if (host.includes(':')) {
      const h = host.toLowerCase();
      if (h === '::' || h === '::1') return true;
      if (h.startsWith('fe80:') || h.startsWith('fc') || h.startsWith('fd')) return true;
      if (h.startsWith('::ffff:')) return DownloadManager.isPrivateHost(h.slice(7));
    }
    return false;
  }

  /** Build the in-memory record for a download that is about to be queued. */
  _newDownload({ id, url, folder, name, connections, startTime }) {
    const filename = FileUtils.extractFilename(url);
    return {
      id,
      url,
      folder: folder || '',
      filename,
      name: name || filename,
      status: 'queued',
      progress: 0,
      speed: '0 KB/s',
      downloaded: null,
      total: null,
      eta: '-',
      startTime: startTime || Date.now(),
      method: 'aria2c',
      connections: connections || this.config.DEFAULT_CONNECTIONS,
      error: null,
    };
  }

  /**
   * After a restart, list jobs that are still in the Redis queue so they are
   * visible and can be cancelled before the worker reaches them.
   */
  async restoreQueued() {
    for (const job of await this.queueService.getPendingJobs()) {
      const { downloadId, url, folder, connections, name } = job.data;
      if (this.downloads.has(downloadId) || this.cancelledIds.has(downloadId)) continue;
      const info = this._newDownload({
        id: downloadId, url, folder, connections, name, startTime: job.timestamp,
      });
      info.jobId = job.id;
      this.downloads.set(downloadId, info);
    }
  }

  /**
   * Enqueue a download. Creates the download info, stores it as 'queued',
   * and adds a job to BullMQ. The worker will call processDownload().
   */
  createDownload(url, folder, connections, name = '') {
    // Validate URL (protocol + SSRF guard)
    const urlError = DownloadManager.validateUrl(url);
    if (urlError) {
      throw new Error(urlError);
    }

    // Validate folder stays within the base download directory
    let safeFolder = '';
    if (folder) {
      safeFolder = path.relative(this.baseDir, FileUtils.resolveWithin(this.baseDir, folder));
    }

    this.folderPolicy?.assertCanAddTo(safeFolder);

    // Clamp connections to a sane range
    const parsedConnections = parseInt(connections, 10);
    const conn = Number.isFinite(parsedConnections) && parsedConnections >= 1
      ? Math.min(parsedConnections, 16)
      : this.config.DEFAULT_CONNECTIONS;

    const downloadId = uuidv4();
    const downloadInfo = this._newDownload({
      id: downloadId, url, folder: safeFolder, name, connections: conn,
    });

    this.downloads.set(downloadId, downloadInfo);
    this.logger.download('download_queued', {
      id: downloadId, url, folder: safeFolder, name: downloadInfo.name, connections: conn
    });

    // Broadcast queued state to frontend
    this.sse.broadcast({
      type: 'download_queued',
      download: this._serializeDownload(downloadInfo),
    });

    // Enqueue into BullMQ
    this.queueService.addDownload({
      downloadId,
      url,
      folder: safeFolder,
      connections: conn,
      name,
    }).then((jobId) => {
      downloadInfo.jobId = jobId;
      // Cancelled before the queue handed back a job id
      if (downloadInfo.cancelled) this._removeQueuedJob(downloadInfo);
    }).catch((err) => {
      this.logger.error('Failed to enqueue download', { id: downloadId, error: err.message });
      downloadInfo.status = 'failed';
      downloadInfo.error = 'Could not add to the queue: ' + err.message;
      this._finish(downloadInfo);
    });

    return { downloadId, message: 'Download queued' };
  }

  /**
   * Called by the BullMQ worker. Spawns aria2c and returns a promise
   * that resolves on success or rejects on failure (triggering retry).
   */
  processDownload(job) {
    const { downloadId, url, folder, connections, name } = job.data;

    return new Promise((resolve, reject) => {
      let downloadInfo = this.downloads.get(downloadId);

      // Cancelled while still waiting in the queue — never start it.
      if (this.cancelledIds.delete(downloadId)) {
        resolve();
        return;
      }

      // On retries, the download may already exist in memory
      if (!downloadInfo) {
        downloadInfo = this._newDownload({
          id: downloadId, url, folder, name, connections, startTime: job.timestamp,
        });
        this.downloads.set(downloadId, downloadInfo);
      }
      downloadInfo.jobId = job.id;

      // Prepare download path — download directly into the selected folder.
      // The display name is purely cosmetic and does not create a subfolder.
      const downloadPath = FileUtils.resolveWithin(this.baseDir, folder || '');
      FileUtils.ensureDirectory(downloadPath);
      downloadInfo.downloadPath = downloadPath;

      // Save URL to file for aria2c
      const urlFilePath = path.join('/tmp', `${downloadId}.url`);
      fs.writeFileSync(urlFilePath, url);
      downloadInfo.urlFilePath = urlFilePath;

      // Update status
      downloadInfo.status = 'downloading';
      downloadInfo.progress = 0;
      downloadInfo.error = null;

      if (job.attemptsMade > 0) {
        this.logger.download('download_retrying', {
          id: downloadId, attempt: job.attemptsMade + 1, name: downloadInfo.name,
        });
      }

      this.sse.broadcastDownloadStarted(this._serializeDownload(downloadInfo));

      const numConnections = connections || this.config.DEFAULT_CONNECTIONS;
      const aria2cArgs = [
        '-x', numConnections.toString(),
        '-s', numConnections.toString(),
        '-d', downloadPath,
        '-o', downloadInfo.filename,
        '--console-log-level=notice',
        '--summary-interval=1',
        '-i', urlFilePath,
      ];

      const downloadProcess = spawn('aria2c', aria2cArgs);
      downloadInfo.process = downloadProcess;

      const stdoutPaths = this._createPathTracker(downloadInfo);
      const stderrPaths = this._createPathTracker(downloadInfo);

      downloadProcess.stdout.on('data', (data) => {
        stdoutPaths.push(data.toString());
        this.parseAria2cOutput(data.toString(), downloadInfo);
      });

      downloadProcess.stderr.on('data', (data) => {
        stderrPaths.push(data.toString());
        this.parseAria2cOutput(data.toString(), downloadInfo);
      });

      // aria2c could not be started at all; 'close' follows with a null code
      let spawnError = null;
      downloadProcess.on('error', (err) => { spawnError = err; });

      downloadProcess.on('close', (code) => {
        stdoutPaths.flush();
        stderrPaths.flush();
        downloadInfo.process = null;

        // Clean up temp URL file
        if (fs.existsSync(urlFilePath)) {
          fs.unlinkSync(urlFilePath);
        }

        // Leave the job unfinished so the queue picks it up after the restart.
        if (this.shuttingDown) return;

        // User cancelled the download — status is already 'cancelled' and persisted;
        // resolve (not reject) so BullMQ doesn't schedule a retry.
        if (downloadInfo.cancelled) {
          // Only now has aria2c stopped writing and reported its final path.
          this._deletePartialFile(downloadInfo);
          resolve();
          return;
        }

        if (code === 0) {
          downloadInfo.status = 'completed';
          downloadInfo.progress = 100;
          this.logger.download('download_completed', {
            id: downloadInfo.id, name: downloadInfo.name, total: downloadInfo.total
          });
          this._releaseSharedFile(downloadInfo);
          this._finish(downloadInfo);
          resolve();
        } else {
          const error = spawnError
            ? `Could not start aria2c: ${spawnError.message}`
            : ARIA2_ERRORS[code] || `Download failed (aria2c exit code ${code})`;
          downloadInfo.error = error;
          this.logger.downloadError('download_failed', {
            id: downloadInfo.id, name: downloadInfo.name,
            url: downloadInfo.url, error, exitCode: code
          });
          // Don't persist or broadcast yet — BullMQ may retry
          reject(new Error(error));
        }
      });
    });
  }

  /**
   * Called when all BullMQ retries are exhausted.
   */
  onDownloadFailed(job, err) {
    const { downloadId } = job.data;
    const downloadInfo = this.downloads.get(downloadId);
    if (downloadInfo && !downloadInfo.cancelled) {
      downloadInfo.status = 'failed';
      downloadInfo.error = err.message;
      this._finish(downloadInfo);
    }
  }

  /** Called when an attempt failed and the queue will try again after a wait. */
  onDownloadRetrying(job, err) {
    const info = this.downloads.get(job.data.downloadId);
    if (!info || info.cancelled) return;
    Object.assign(info, {
      status: 'retrying',
      error: err.message,
      speed: '0 KB/s',
      eta: '-',
      attempt: job.attemptsMade + 1,
      maxAttempts: job.opts.attempts,
    });
    this.sse.broadcast({
      type: 'download_retrying',
      id: info.id,
      error: info.error,
      attempt: info.attempt,
      maxAttempts: info.maxAttempts,
    });
  }

  /**
   * Save a finished download and drop it from memory, so the database is the
   * only place that remembers it. Kept in memory if saving fails.
   */
  _finish(info) {
    info.finishedAt = Date.now();
    if (this._persistDownload(info)) this.downloads.delete(info.id);
    if (info.status === 'cancelled') {
      this.sse.broadcastDownloadCancelled(info.id);
    } else {
      this.sse.broadcastDownloadComplete(this._serializeDownload(info));
    }
  }

  /**
   * A second download of the same URL can write to the same file. Once one of
   * them has finished it, cancelling the other must not delete it.
   */
  _releaseSharedFile(finished) {
    if (!finished.outputPath) return;
    for (const other of this.downloads.values()) {
      if (other !== finished && other.outputPath === finished.outputPath) other.keepFile = true;
    }
  }

  /**
   * Retry a failed download by re-enqueuing it.
   */
  async retryDownload(id) {
    const saved = this.downloads.get(id) || this.db.getDownloadById(id);
    if (!saved) {
      throw new Error('Download not found');
    }
    if (saved.status !== 'failed') {
      throw new Error('Only failed downloads can be retried');
    }

    const downloadInfo = this._newDownload(saved);
    this.downloads.set(id, downloadInfo);

    this.sse.broadcast({
      type: 'download_queued',
      download: this._serializeDownload(downloadInfo),
    });

    try {
      downloadInfo.jobId = await this.queueService.addDownload({
        downloadId: id,
        url: downloadInfo.url,
        folder: downloadInfo.folder,
        connections: downloadInfo.connections,
        name: downloadInfo.name,
      });
    } catch (err) {
      downloadInfo.status = 'failed';
      downloadInfo.error = 'Could not add to the queue: ' + err.message;
      this._finish(downloadInfo);
      throw new Error(downloadInfo.error);
    }
    if (downloadInfo.cancelled) this._removeQueuedJob(downloadInfo);

    this.logger.download('download_retry_manual', { id, name: downloadInfo.name });
    return { success: true };
  }

  parseAria2cOutput(output, downloadInfo) {
    // aria2c still prints while shutting down; a progress event at that point
    // would flip a cancelled download back to "downloading" in the UI.
    if (downloadInfo.cancelled) return;

    const { progress, speed, eta, downloaded, total } = downloadInfo;
    const progressMatch = output.match(/\((\d+)%\)/);
    if (progressMatch) {
      downloadInfo.progress = parseInt(progressMatch[1]);
    }

    const speedMatch = output.match(/DL:([\d.]+[KMG]iB)/);
    if (speedMatch) {
      downloadInfo.speed = speedMatch[1] + '/s';
    }

    const etaMatch = output.match(/ETA:([\dsmh]+)/);
    if (etaMatch) {
      downloadInfo.eta = etaMatch[1];
    }

    const sizeMatch = output.match(/([\d.]+[KMG]iB)\/([\d.]+[KMG]iB)/);
    if (sizeMatch) {
      downloadInfo.downloaded = sizeMatch[1];
      downloadInfo.total = sizeMatch[2];
    }

    // aria2c prints several lines a second; only report real changes
    if (progress !== downloadInfo.progress || speed !== downloadInfo.speed
      || eta !== downloadInfo.eta || downloaded !== downloadInfo.downloaded
      || total !== downloadInfo.total) {
      this.sse.broadcastDownloadProgress(downloadInfo);
    }
  }

  getDownloads() {
    const merged = new Map();

    // History from DB (lower priority)
    for (const row of this.db.getHistory()) {
      merged.set(row.id, {
        id: row.id,
        url: row.url,
        folder: row.folder,
        filename: row.filename,
        name: row.name,
        status: row.status,
        progress: row.status === 'completed' ? 100 : 0,
        speed: '0 B/s',
        eta: '-',
        downloaded: row.downloaded,
        total: row.total,
        method: row.method,
        startTime: row.started_at,
        finishedAt: row.finished_at,
        error: row.error
      });
    }

    // Active in-memory downloads (higher priority)
    for (const d of this.downloads.values()) {
      merged.set(d.id, this._serializeDownload(d));
    }

    return Array.from(merged.values())
      .sort((a, b) => (b.startTime || 0) - (a.startTime || 0));
  }

  _serializeDownload(d) {
    return {
      id: d.id,
      url: d.url,
      folder: d.folder,
      filename: d.filename,
      name: d.name,
      status: d.status,
      progress: d.progress,
      speed: d.speed,
      eta: d.eta,
      downloaded: d.downloaded,
      total: d.total,
      method: d.method,
      startTime: d.startTime,
      finishedAt: d.finishedAt || null,
      attempt: d.attempt,
      maxAttempts: d.maxAttempts,
      error: d.error,
    };
  }

  getHistory(limit = 100, offset = 0) {
    return this.db.getHistory(limit, offset);
  }

  removeFromHistory(id) {
    const active = this.downloads.get(id);
    if (active && !['completed', 'failed', 'cancelled'].includes(active.status)) {
      throw new Error('This download is still active. Cancel it first.');
    }
    this.downloads.delete(id);
    this.db.deleteDownload(id);
    this.sse.broadcast({ type: 'download_removed', id });
  }

  clearHistory() {
    this.db.clearHistory();
    this.sse.broadcast({ type: 'history_cleared' });
  }

  _persistDownload(downloadInfo) {
    try {
      this.db.saveDownload(downloadInfo);
      return true;
    } catch (err) {
      this.logger.error('Failed to persist download', { id: downloadInfo.id, error: err.message });
      return false;
    }
  }

  cancelDownload(id) {
    const download = this.downloads.get(id) || this.db.getDownloadById(id);
    if (!download) {
      throw new Error('Download not found');
    }
    if (['completed', 'failed', 'cancelled'].includes(download.status)) {
      throw new Error(`Download is already ${download.status}`);
    }

    // Mark as user-cancelled so the worker's 'close' handler resolves instead
    // of rejecting (which would trigger a BullMQ retry and resurrect the download).
    download.cancelled = true;

    this._removeQueuedJob(download);

    if (download.process) {
      // The 'close' handler deletes the partial file once aria2c has exited.
      download.process.kill();
    } else {
      this.cancelledIds.add(id);
      this._deletePartialFile(download);
    }

    download.status = 'cancelled';
    download.error = null;
    this._finish(download);
    this.logger.download('download_cancelled', { id, name: download.name });

    return { success: true };
  }

  _removeQueuedJob(download) {
    if (!download.jobId) return;
    this.queueService.removeJob(download.jobId).catch((err) => {
      this.logger.error('Failed to remove queued job', { id: download.id, error: err.message });
    });
  }

  /**
   * Learn which file aria2c is really writing. It is often not
   * folder/filename: the server can supply another name, and aria2c saves to
   * "name.1.ext" when the name is taken. Output is buffered into whole lines
   * because a path can be split across two chunks.
   */
  _createPathTracker(downloadInfo) {
    let buffer = '';
    const readLine = (line) => {
      const outputPath = DownloadManager.parseOutputPath(line);
      if (outputPath && path.dirname(outputPath) === downloadInfo.downloadPath) {
        downloadInfo.outputPath = outputPath;
        // Show the name the file really has, unless the user chose one
        const filename = path.basename(outputPath);
        if (downloadInfo.name === downloadInfo.filename) downloadInfo.name = filename;
        downloadInfo.filename = filename;
      }
    };
    return {
      push(chunk) {
        const lines = (buffer + chunk).split(/[\r\n]+/);
        buffer = lines.pop();
        lines.forEach(readLine);
      },
      flush() {
        readLine(buffer);
        buffer = '';
      },
    };
  }

  /** Return the absolute output path reported in a line of aria2c output, or null. */
  static parseOutputPath(line) {
    const text = line.replace(/\x1b\[[\d;]*m/g, '');
    const match = text.match(/^FILE: (\/.+)$/)
      || text.match(/File already exists\. Renamed to (\/.+)\.$/)
      || text.match(/Download GID#\w+ not complete: (\/.+)$/)
      || text.match(/Download complete: (\/.+)$/);
    return match ? match[1] : null;
  }

  /**
   * Delete what a cancelled download wrote. Only touches the path aria2c
   * reported: if none was reported, nothing is deleted, because guessing from
   * the URL could remove a file the user already had.
   */
  _deletePartialFile(download) {
    const filePath = download.outputPath;
    if (!filePath || download.keepFile) return;

    // Two downloads of the same URL can share a file; leave it to the other one.
    for (const other of this.downloads.values()) {
      if (other !== download && other.outputPath === filePath && !other.cancelled) return;
    }

    for (const target of [filePath, `${filePath}.aria2`]) {
      try {
        fs.rmSync(target, { force: true });
      } catch (e) {
        this.logger.error('Failed to delete download file', { path: target, error: e.message });
      }
    }
  }

  /** True if a started download is writing to this file, or somewhere inside this folder. */
  isPathInUse(itemPath) {
    const target = path.resolve(this.baseDir, itemPath);
    return [...this.downloads.values()].some((d) => {
      if (!d.downloadPath || d.cancelled) return false;
      const insideFolder = d.downloadPath === target || d.downloadPath.startsWith(target + path.sep);
      const isFile = d.outputPath && [d.outputPath, `${d.outputPath}.aria2`].includes(target);
      return insideFolder || Boolean(isFile);
    });
  }

  /** Stop aria2c cleanly so partial files can be resumed after a restart. */
  async shutdown() {
    this.shuttingDown = true;
    const running = [...this.downloads.values()].map((d) => d.process).filter(Boolean);
    await Promise.all(running.map((p) => new Promise((resolve) => {
      p.once('close', resolve);
      p.kill();
      setTimeout(resolve, 5000).unref();
    })));
  }

  getDownloadCount() {
    return this.downloads.size;
  }

  async getQueueStatus() {
    if (!this.queueService) return null;
    return this.queueService.getQueueStatus();
  }
}

module.exports = DownloadManager;
