import { lstat, mkdir, realpath, symlink, unlink } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const source = await realpath(fileURLToPath(new URL('../.agents/skills/thedrawer', import.meta.url)));
const { values } = parseArgs({ options: {
  project: { type: 'string' }, remove: { type: 'boolean' }, 'codex-only': { type: 'boolean' },
} });
const destination = values.project ? resolve(values.project) : homedir();
const shared = join(destination, '.agents', 'skills', 'thedrawer');
const claude = join(destination, '.claude', 'skills', 'thedrawer');
const remove = values.remove;
const targets = [[shared, source]];
if (!values['codex-only']) targets.push([claude, shared]);
const changes = [];
for (const [dest, from] of targets) {
  const existing = await lstat(dest).catch(e => { if (e.code !== 'ENOENT') throw e; });
  if (existing) {
    if (!existing.isSymbolicLink() || await realpath(dest).catch(() => '') !== source) {
      throw new Error('Another skill already occupies ' + dest + '. Your installation has been preserved.');
    }
    if (remove) changes.push([dest, from]);
  } else if (!remove) changes.push([dest, from]);
}
for (const [dest, from] of remove ? changes.reverse() : changes) {
  if (remove) await unlink(dest);
  else {
    await mkdir(dirname(dest), { recursive: true });
    await symlink(process.platform === 'win32' ? from : relative(dirname(dest), from), dest, process.platform === 'win32' ? 'junction' : 'dir');
  }
}
console.log(remove ? 'Removed The Drawer skill links.' : 'The Drawer skill is ready. Open a new agent session.\n' + shared);
