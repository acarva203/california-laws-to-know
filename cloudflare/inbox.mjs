import {DurableObject} from 'cloudflare:workers';

// Only the Worker can call this method. The editor reads reports in Data Studio.
// No report data is returned to the browser or sent to GitHub.
export class CorrectionInbox extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS reports (
      received_utc TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      reviewed INTEGER NOT NULL DEFAULT 0,
      entry TEXT NOT NULL,
      page_url TEXT NOT NULL,
      description TEXT NOT NULL,
      source_url TEXT NOT NULL,
      submission_id TEXT PRIMARY KEY
    )`);
  }

  submit({id, entry, page, description, source}) {
    // An interrupted POST can be safely retried with the same form.
    this.sql.exec(`INSERT INTO reports (submission_id, entry, page_url, description, source_url)
                   VALUES (?, ?, ?, ?, ?) ON CONFLICT (submission_id) DO NOTHING`,
                  id, entry, page, description, source);
  }
}
