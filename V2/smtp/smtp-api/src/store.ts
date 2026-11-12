import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';

export type Status = 'RECEIVED' | 'SENT_TO_SMTP' | 'FAILED' | 'UNKNOWN';
export interface RecordRow {
  id: string;
  key: string;
  digest: string;
  status: Status;
  createdAt: string;
  updatedAt: string;
}
function asRecord(row: Record<string, unknown> | undefined): RecordRow | undefined {
  if (!row) return undefined;
  const { id, key, digest, status, createdAt, updatedAt } = row;
  if (typeof id !== 'string' || typeof key !== 'string' || typeof digest !== 'string' ||
      typeof createdAt !== 'string' || typeof updatedAt !== 'string' ||
      (status !== 'RECEIVED' && status !== 'SENT_TO_SMTP' && status !== 'FAILED' && status !== 'UNKNOWN')) {
    throw new Error('Invalid stored message record');
  }
  return { id, key, digest, status, createdAt, updatedAt };
}

export class Store {
  private readonly db: DatabaseSync;
  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY, key TEXT UNIQUE NOT NULL, digest TEXT NOT NULL,
        status TEXT NOT NULL, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL
      );
      UPDATE messages SET status = 'UNKNOWN', updatedAt = datetime('now') WHERE status = 'RECEIVED';`);
  }
  reserve(key: string, digest: string): { record: RecordRow; created: boolean } {
    const existing = asRecord(this.db.prepare('SELECT * FROM messages WHERE key = ?').get(key));
    if (existing) return { record: existing, created: false };
    const now = new Date().toISOString();
    const record: RecordRow = { id: randomUUID(), key, digest, status: 'RECEIVED', createdAt: now, updatedAt: now };
    this.db.prepare('INSERT INTO messages VALUES (?, ?, ?, ?, ?, ?)').run(record.id, key, digest, record.status, now, now);
    return { record, created: true };
  }
  update(id: string, status: Status): void {
    this.db.prepare('UPDATE messages SET status = ?, updatedAt = ? WHERE id = ?').run(status, new Date().toISOString(), id);
  }
  get(id: string): RecordRow | undefined {
    return asRecord(this.db.prepare('SELECT * FROM messages WHERE id = ?').get(id));
  }
  close(): void { this.db.close(); }
}
