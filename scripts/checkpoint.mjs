import { DatabaseSync } from 'node:sqlite';

const dbPath = process.env.DATABASE_PATH || 'data/workbench.sqlite';
const db = new DatabaseSync(dbPath);
try {
  db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  console.log(`checkpointed ${dbPath}`);
} finally {
  db.close();
}
