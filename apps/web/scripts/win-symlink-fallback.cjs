'use strict';

const fs = require('node:fs');
const path = require('node:path');

if (process.platform === 'win32') {
  const origSymlink = fs.promises.symlink.bind(fs.promises);
  fs.promises.symlink = async function symlinkWithWinFallback(target, linkPath, type) {
    try {
      return await origSymlink(target, linkPath, type);
    } catch (err) {
      if (!err || (err.code !== 'EPERM' && err.code !== 'EACCES')) {
        throw err;
      }
      const resolvedTarget = path.isAbsolute(target)
        ? target
        : path.resolve(path.dirname(linkPath), target);
      const stat = await fs.promises.stat(resolvedTarget);
      if (stat.isDirectory()) {
        try {
          return await origSymlink(resolvedTarget, linkPath, 'junction');
        } catch (junctionErr) {
          if (junctionErr && junctionErr.code === 'EEXIST') {
            return;
          }
          await fs.promises.cp(resolvedTarget, linkPath, {
            recursive: true,
            dereference: true,
          });
          return;
        }
      }
      await fs.promises.copyFile(resolvedTarget, linkPath);
    }
  };
}
