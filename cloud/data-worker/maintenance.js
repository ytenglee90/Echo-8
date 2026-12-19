
const BOOK_TABLES = ['book_upload_refs', 'book_uploads', 'book_read_refs', 'book_reads', 'book_refs', 'book_blocks', 'book_heads', 'leases'];
const ROW_BATCH = 200;

export async function maintainProject(env, project) {
  let removed = 0;
  if (project.deleted_at != null) {
    // Recheck the tombstone in each bounded statement, including interrupted retries.
    const statements = BOOK_TABLES.map(table => env.DB.prepare(`DELETE FROM ${table} WHERE rowid IN
      (SELECT rowid FROM ${table} WHERE project_id=? LIMIT ${ROW_BATCH}) AND EXISTS (SELECT 1 FROM projects WHERE id=? AND deleted_at IS NOT NULL)`)
      .bind(project.id, project.id));
    for (const result of await env.DB.batch(statements)) removed += Number(result.meta?.changes ?? 0);
    const remaining = await env.DB.prepare(`SELECT ${BOOK_TABLES.map(table => `(SELECT COUNT(*) FROM ${table} WHERE project_id=?)`).join('+')} AS count`)
      .bind(...BOOK_TABLES.map(() => project.id)).first();
    if (!Number(remaining.count)) await env.DB.prepare('DELETE FROM projects WHERE id=? AND deleted_at IS NOT NULL').bind(project.id).run();
    return removed;
  }
  const statements=[];
  statements.push(env.DB.prepare(`DELETE FROM book_upload_refs WHERE project_id=? AND save_id IN
    (SELECT save_id FROM book_uploads WHERE project_id=? AND expires_at<=?)`).bind(project.id, project.id, Date.now()));
  statements.push(env.DB.prepare('DELETE FROM book_uploads WHERE project_id=? AND expires_at<=?').bind(project.id, Date.now()));
  statements.push(env.DB.prepare('DELETE FROM book_reads WHERE project_id=? AND expires_at<=?').bind(project.id, Date.now()));
  statements.push(env.DB.prepare(`DELETE FROM book_blocks WHERE project_id=? AND hash IN
    (SELECT b.hash FROM book_blocks b WHERE b.project_id=? AND b.updated_at<?
      AND NOT EXISTS (SELECT 1 FROM book_refs r WHERE r.project_id=b.project_id AND r.hash=b.hash)
      AND NOT EXISTS (SELECT 1 FROM book_read_refs r JOIN book_reads active ON active.project_id=r.project_id AND active.reader_id=r.reader_id
        WHERE r.project_id=b.project_id AND r.hash=b.hash AND active.expires_at>?)
      AND NOT EXISTS (SELECT 1 FROM book_upload_refs r JOIN book_uploads u ON u.project_id=r.project_id AND u.save_id=r.save_id
        WHERE r.project_id=b.project_id AND r.hash=b.hash AND r.action='add' AND u.expires_at>?) LIMIT ${ROW_BATCH})`)
    .bind(project.id, project.id, Date.now() - 60_000, Date.now(),Date.now()));
  for (const result of await env.DB.batch(statements)) removed += Number(result.meta?.changes ?? 0);
  return removed;
}

/** Small, resumable jobs; no book bodies, keys or unbounded event logs in diagnostics. */
export async function runMaintenance(env, force = false) {
  const owner = crypto.randomUUID();
  const now = Date.now();
  const status = await env.DB.prepare("SELECT * FROM maintenance_status WHERE id='latest'").first();
  if (!force && now - Number(status?.last_run_at ?? 0) < 60_000) return { skipped: 'recent' };
  const lock = await env.DB.prepare(`INSERT INTO maintenance_lock(id,owner,expires_at) VALUES ('global',?,?)
    ON CONFLICT(id) DO UPDATE SET owner=excluded.owner, expires_at=excluded.expires_at WHERE maintenance_lock.expires_at<=?`)
    .bind(owner, now + 120_000, now).run();
  if (!lock.meta?.changes) return { skipped: 'busy' };
  let removed = 0;
  let errors = 0;
  try {
    const projects = await env.DB.prepare(`SELECT p.* FROM projects p LEFT JOIN book_maintenance m ON m.project_id=p.id
      ORDER BY m.checked_at IS NOT NULL, m.checked_at ASC, p.deleted_at IS NULL, p.id LIMIT 2`).all();
    for (const project of projects.results) {
      let error;
      try { removed += await maintainProject(env, project); }
      catch { errors++; error = '自动维护未完成，数据已保留，稍后重试'; }
      await env.DB.prepare(`INSERT INTO book_maintenance(project_id,checked_at,removed_rows,error)
        SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM projects WHERE id=?)
        ON CONFLICT(project_id) DO UPDATE SET checked_at=excluded.checked_at, removed_rows=excluded.removed_rows, error=excluded.error`)
        .bind(project.id, now, removed, error ?? null, project.id).run();
    }
    await env.DB.prepare(`INSERT INTO maintenance_status(id,last_run_at,removed_rows,error_count) VALUES ('latest',?,?,?)
      ON CONFLICT(id) DO UPDATE SET last_run_at=excluded.last_run_at, removed_rows=excluded.removed_rows,error_count=excluded.error_count`)
      .bind(now, removed, errors).run();
    return { checkedAt: now, removedRows: removed, errors };
  } finally {
    await env.DB.prepare('DELETE FROM maintenance_lock WHERE id=? AND owner=?').bind('global', owner).run();
  }
}

export async function maintenanceStatus(env) {
  const row = await env.DB.prepare("SELECT * FROM maintenance_status WHERE id='latest'").first();
  return row ? { checkedAt: Number(row.last_run_at), removedRows: Number(row.removed_rows), errors: Number(row.error_count) } : undefined;
}
