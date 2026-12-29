const fs = require('fs');
const path = require('path');

const isSameOrInside = (child, parent) => child === parent || child.startsWith(parent + path.sep);

/**
 * Protects folders that other apps depend on. Paths are relative to the
 * download folder.
 *  - keep:     the folder itself cannot be deleted, renamed or moved
 *  - readOnly: also nothing inside it can be changed or added
 */
class FolderPolicy {
  constructor(baseDir, { keep = [], readOnly = [] } = {}) {
    this.root = path.resolve(baseDir);
    this.readOnly = readOnly.map((p) => path.resolve(this.root, p));
    this.keep = [...keep.map((p) => path.resolve(this.root, p)), ...this.readOnly];
  }

  /** The path as given, and where it really is if it goes through a link. */
  _locations(relativePath) {
    const full = path.resolve(this.root, relativePath || '');
    try {
      const realRoot = fs.realpathSync(this.root);
      const real = path.join(fs.realpathSync(path.dirname(full)), path.basename(full));
      return [full, path.join(this.root, path.relative(realRoot, real))];
    } catch {
      return [full]; // parent does not exist yet
    }
  }

  /** Can this item be deleted, renamed or moved? */
  canChange(itemPath) {
    return !this._locations(itemPath).some((item) =>
      this.keep.some((p) => isSameOrInside(p, item)) // the item is, or contains, a kept folder
      || this.readOnly.some((p) => isSameOrInside(item, p)));
  }

  /** Can something be added to this folder? */
  canAddTo(folderPath) {
    return !this._locations(folderPath).some((folder) =>
      this.readOnly.some((p) => isSameOrInside(folder, p)));
  }

  assertCanChange(itemPath) {
    if (!this.canChange(itemPath)) {
      throw new Error('This folder is protected because another app uses it');
    }
  }

  assertCanAddTo(folderPath) {
    if (!this.canAddTo(folderPath)) {
      throw new Error('Nothing can be added here, because another app uses this folder');
    }
  }
}

module.exports = FolderPolicy;
