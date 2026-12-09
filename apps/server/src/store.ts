import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DATA } from './paths.ts';

export { DATA, ROOT } from './paths.ts';

export const db = new DatabaseSync(path.join(DATA, 'boq.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS docs (
    col TEXT NOT NULL, id TEXT NOT NULL, parent TEXT, json TEXT NOT NULL, updated INTEGER NOT NULL,
    PRIMARY KEY (col, id)
  );
  CREATE INDEX IF NOT EXISTS docs_parent ON docs (col, parent);
`);

/** A small document store on SQLite: collections of JSON documents, each with an optional parent. */
export const store = {
  get<T>(col: string, id: string): T | null {
    const row = db.prepare('SELECT json FROM docs WHERE col = ? AND id = ?').get(col, id) as { json: string } | undefined;
    return row ? JSON.parse(row.json) as T : null;
  },
  list<T>(col: string, parent?: string): T[] {
    const rows = (parent == null
      ? db.prepare('SELECT json FROM docs WHERE col = ? ORDER BY updated').all(col)
      : db.prepare('SELECT json FROM docs WHERE col = ? AND parent = ? ORDER BY updated').all(col, parent)) as { json: string }[];
    return rows.map(r => JSON.parse(r.json) as T);
  },
  put<T>(col: string, id: string, parent: string | null, doc: T): T {
    db.prepare('INSERT INTO docs (col, id, parent, json, updated) VALUES (?, ?, ?, ?, ?) ON CONFLICT (col, id) DO UPDATE SET parent = excluded.parent, json = excluded.json, updated = excluded.updated')
      .run(col, id, parent, JSON.stringify(doc), Date.now());
    return doc;
  },
  del(col: string, id: string) { db.prepare('DELETE FROM docs WHERE col = ? AND id = ?').run(col, id); },
  delByParent(col: string, parent: string) { db.prepare('DELETE FROM docs WHERE col = ? AND parent = ?').run(col, parent); },
};

export function projectDir(projectId: string, ...parts: string[]) {
  const dir = path.join(DATA, 'projects', projectId.replace(/[^a-z0-9_-]/gi, ''), ...parts);
  return dir;
}
