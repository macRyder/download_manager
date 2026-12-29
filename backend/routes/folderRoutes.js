const express = require('express');
const path = require('path');
const FileUtils = require('../utils/fileUtils');

function createFolderRoutes(baseDir, { sseService, extractionService, downloadManager, folderPolicy }) {
  const router = express.Router();

  // Tell every open page that folder contents changed
  const filesChanged = () => sseService.broadcast({ type: 'files_changed' });

  // Refuse protected folders, and files a running download is still writing
  const assertCanChange = (itemPath) => {
    folderPolicy.assertCanChange(itemPath);
    if (downloadManager.isPathInUse(itemPath)) {
      throw new Error('A download is still saving here. Wait for it to finish, or cancel it first.');
    }
  };

  // Get folder structure (only folders)
  router.get('/', (req, res) => {
    const basePath = req.query.path || '';

    try {
      const result = FileUtils.getFolderStructure(baseDir, basePath);
      res.json({ ...result, readOnly: !folderPolicy.canAddTo(basePath) });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });

  // List directory contents (files and folders)
  router.get('/list', async (req, res) => {
    const basePath = req.query.path || '';

    try {
      const { items, currentPath } = await FileUtils.listDirectory(baseDir, basePath);
      res.json({
        currentPath,
        readOnly: !folderPolicy.canAddTo(basePath),
        items: items.map((item) => ({ ...item, isProtected: !folderPolicy.canChange(item.path) })),
      });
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
      folderPolicy.assertCanAddTo(parentPath);
      const newPath = FileUtils.createFolder(baseDir, folderName, parentPath);
      filesChanged();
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
      assertCanChange(itemPath);
      FileUtils.deleteItem(baseDir, itemPath);
      filesChanged();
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
      assertCanChange(itemPath);
      const newPath = FileUtils.renameItem(baseDir, itemPath, newName);
      filesChanged();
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
      assertCanChange(sourcePath);
      folderPolicy.assertCanAddTo(destinationPath);
      const newPath = FileUtils.moveItem(baseDir, sourcePath, destinationPath || '');
      filesChanged();
      res.json({ success: true, newPath });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });

  // Extract archive file (responds immediately; progress arrives as events)
  router.post('/extract', (req, res) => {
    const { itemPath } = req.body;

    if (!itemPath) {
      return res.status(400).json({ error: 'Item path is required' });
    }

    try {
      folderPolicy.assertCanAddTo(path.dirname(itemPath)); // extracts next to the archive
      const { id, filename } = extractionService.start(itemPath);
      res.json({ success: true, extractionId: id, filename });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });

  // Running and recently finished extractions
  router.get('/extractions', (req, res) => {
    res.json(extractionService.list());
  });

  return router;
}

module.exports = createFolderRoutes;
