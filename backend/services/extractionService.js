const path = require('path');
const { v4: uuidv4 } = require('uuid');
const FileUtils = require('../utils/fileUtils');

/**
 * Runs archive extractions and remembers them for a while, so a page that was
 * closed or disconnected can still find out how they went.
 */
class ExtractionService {
  constructor(baseDir, sseService, logger, keepFinishedMs = 10 * 60 * 1000) {
    this.baseDir = baseDir;
    this.sse = sseService;
    this.logger = logger;
    this.keepFinishedMs = keepFinishedMs;
    this.extractions = new Map();
  }

  list() {
    return Array.from(this.extractions.values());
  }

  /** Starts in the background and returns at once. Throws if it cannot start. */
  start(itemPath) {
    if (!FileUtils.isArchive(itemPath)) {
      throw new Error('File is not a supported archive format');
    }
    const { outputDir } = FileUtils.prepareExtraction(this.baseDir, itemPath);

    const extraction = {
      id: uuidv4(),
      filename: path.basename(itemPath),
      itemPath,
      outputPath: path.relative(path.resolve(this.baseDir), outputDir),
      status: 'extracting',
      percent: 0,
      extracted: 0,
      total: 0,
    };
    this.extractions.set(extraction.id, extraction);
    this._broadcast('extraction_started', extraction);
    this.logger.sse('extraction_started', { extractionId: extraction.id, itemPath });
    this._run(extraction);
    return extraction;
  }

  async _run(extraction) {
    let lastPercent = -1;
    try {
      const { fileCount } = await FileUtils.extractArchive(
        this.baseDir,
        extraction.itemPath,
        (percent, extracted, total) => {
          Object.assign(extraction, { percent, extracted, total });
          // Every 5% is enough for a progress bar
          if (percent === 100 || percent - lastPercent >= 5) {
            lastPercent = percent;
            this._broadcast('extraction_progress', extraction);
          }
        }
      );
      Object.assign(extraction, { status: 'complete', percent: 100, fileCount });
      this._broadcast('extraction_complete', extraction);
      this.logger.sse('extraction_complete', { extractionId: extraction.id, fileCount });
    } catch (err) {
      Object.assign(extraction, { status: 'failed', error: err.message });
      this._broadcast('extraction_failed', extraction);
      this.logger.sseError('extraction_failed', { extractionId: extraction.id, error: err.message });
    }
    setTimeout(() => this.extractions.delete(extraction.id), this.keepFinishedMs).unref();
  }

  _broadcast(type, extraction) {
    this.sse.broadcast({ type, extraction: { ...extraction } });
  }
}

module.exports = ExtractionService;
