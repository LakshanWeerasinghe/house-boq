import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** The repository root: the agent prompt and the built web app are read from here. */
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

/**
 * Where the app keeps its data by default: the per-user application data folder, outside the source tree,
 * so the database and drawings can never be committed by mistake.
 */
export function defaultDataDir(): string {
  const home = os.homedir();
  if (process.platform === 'darwin') return path.join(home, 'Library', 'Application Support', 'House BOQ');
  if (process.platform === 'win32') return path.join(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'House BOQ');
  return path.join(process.env.XDG_DATA_HOME || path.join(home, '.local', 'share'), 'house-boq');
}

/** Versions before 0.2 kept the data in `<repo>/data`. */
const LEGACY = path.join(ROOT, 'data');

/**
 * Moves data left in `<repo>/data` by an older version to the default folder, once.
 * Nothing moves when BOQ_DATA_DIR is set, or when the default folder already has a database.
 */
function migrateLegacy(target: string) {
  if (!fs.existsSync(path.join(LEGACY, 'boq.db')) || fs.existsSync(path.join(target, 'boq.db'))) return;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  try {
    if (fs.existsSync(target)) fs.rmdirSync(target); // only succeeds when empty
    fs.renameSync(LEGACY, target);
    console.log(`Moved the data folder out of the repository:\n  ${LEGACY}\n  → ${target}`);
  } catch (e) {
    // a different disk (EXDEV) or a non-empty target: keep using the old folder rather than lose anything
    console.warn(`Could not move ${LEGACY} to ${target} (${(e as Error).message}). Using the old folder; move it yourself or set BOQ_DATA_DIR.`);
    return LEGACY;
  }
}

function resolveDataDir(): string {
  if (process.env.BOQ_DATA_DIR) return path.resolve(process.env.BOQ_DATA_DIR);
  const target = defaultDataDir();
  return migrateLegacy(target) || target;
}

/** Everything the app stores lives here: the database and the uploaded drawings. */
export const DATA = resolveDataDir();
fs.mkdirSync(DATA, { recursive: true });

/** Port of the local server; the chat agent reaches the MCP endpoint through it. */
export const PORT = Number(process.env.PORT || 4870);
