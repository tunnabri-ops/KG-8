'use strict';
const fs = require('node:fs');
const path = require('node:path');

const SKIP_DIRS = new Set(['node_modules', '.git', '.obsidian', '.trash']);

/* Recursively read every Markdown file under a directory. */
function readVault(dir) {
  const root = path.resolve(dir);
  const files = [];
  const walk = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (entry.name.startsWith('.') && entry.name !== '.') {
        if (entry.isDirectory() && SKIP_DIRS.has(entry.name)) continue;
        if (entry.isDirectory()) continue;
      }
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) walk(full);
      } else if (/\.(md|markdown|mdx)$/i.test(entry.name)) {
        files.push({
          path: path.relative(root, full).replace(/\\/g, '/'),
          content: fs.readFileSync(full, 'utf8'),
        });
      }
    }
  };
  walk(root);
  files.sort((a, b) => a.path.localeCompare(b.path));
  return files;
}

module.exports = { readVault };
