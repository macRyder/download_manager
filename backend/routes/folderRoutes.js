const express = require('express');
const { v4: uuidv4 } = require('uuid');
const FileUtils = require('../utils/fileUtils');

function createFolderRoutes(baseDir, sseService, logger) {
  const router = express.Router();

  // Get folder structure (only folders)
  router.get('/', (req, res) => {
    const basePath = req.query.path || '';

    try {
      const result = FileUtils.getFolderStructure(baseDir, basePath);
      res.json(result);
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });

  // List directory contents (files and folders)
  router.get('/list', async (req, res) => {
    const basePath = req.query.path || '';

    try {
      const result = await FileUtils.listDirectory(baseDir, basePath);
      res.json(result);
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });

  // Create new folder
  router.post('/', (req, res) => {
    const { folderName, parentPath } = req.body;

    if (!folderName) {
      return res.status(400).json({ error: 'Folder name is required' });
    }

    try {
      const newPath = FileUtils.createFolder(baseDir, folderName, parentPath);
      res.json({ success: true, path: newPath });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });

  // Delete file or folder
  router.delete('/item', (req, res) => {
    const { itemPath } = req.body;

    if (!itemPath) {
      return res.status(400).json({ error: 'Item path is required' });
    }

    try {
      FileUtils.deleteItem(baseDir, itemPath);
      res.json({ success: true });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });

  // Rename file or folder
  router.post('/rename', (req, res) => {
    const { itemPath, newName } = req.body;

    if (!itemPath || !newName) {
      return res.status(400).json({ error: 'Item path and new name are required' });
    }

    try {
      const newPath = FileUtils.renameItem(baseDir, itemPath, newName);
      res.json({ success: true, newPath });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });

  // Move file or folder
  router.post('/move', (req, res) => {
    const { sourcePath, destinationPath } = req.body;

    if (!sourcePath || destinationPath === undefined) {
      return res.status(400).json({ error: 'Source and destination paths are required' });
    }

    try {
      const newPath = FileUtils.moveItem(baseDir, sourcePath, destinationPath || '');
      res.json({ success: true, newPath });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });

  // Extract archive file (async — responds immediately, broadcasts progress via SSE)
  router.post('/extract', (req, res) => {
    const { itemPath } = req.body;

    if (!itemPath) {
      return res.status(400).json({ error: 'Item path is required' });
    }

    if (!FileUtils.isArchive(itemPath)) {
      return res.status(400).json({ error: 'File is not a supported archive format' });
    }

    // Validate upfront before going async
    try {
      FileUtils.prepareExtraction(baseDir, itemPath);
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }

    const extractionId = uuidv4();
    const filename = itemPath.split('/').pop();

    // Respond immediately
    res.json({ success: true, extractionId, filename });

    // Broadcast started
    sseService.broadcast({
      type: 'extraction_started',
      extractionId,
      filename,
      itemPath,
    });

    logger.sse('extraction_started', { extractionId, filename, itemPath });

    // Track last broadcast percent to throttle progress events
    let lastBroadcastPercent = -1;

    // Run extraction async
    FileUtils.extractArchive(baseDir, itemPath, (percent, extracted, total) => {
      // Throttle: only broadcast every 5% or at 100%
      if (percent === 100 || percent - lastBroadcastPercent >= 5) {
        lastBroadcastPercent = percent;
        sseService.broadcast({
          type: 'extraction_progress',
          extractionId,
          percent,
          extracted,
          total,
        });
      }
    })
      .then((result) => {
        sseService.broadcast({
          type: 'extraction_complete',
          extractionId,
          filename,
          fileCount: result.fileCount,
        });
        logger.sse('extraction_complete', { extractionId, filename, fileCount: result.fileCount });
      })
      .catch((err) => {
        sseService.broadcast({
          type: 'extraction_failed',
          extractionId,
          filename,
          error: err.message,
        });
        logger.sseError('extraction_failed', { extractionId, filename, error: err.message });
      });
  });

  return router;
}

module.exports = createFolderRoutes;
