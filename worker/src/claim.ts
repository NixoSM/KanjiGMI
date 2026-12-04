/**
 * One run per connection (ip_hash) per day counts: it feeds the % stats and the histogram, and only it may sign the board.
 * The counting run is the first one on that connection to answer a question. Until any run has answered,
 * the first run started holds the place, but it gives it up to a later run that answers first:
 * a tab opened in an in-app browser and left on question 1 must not lock the player out of the board.
 * Returns true when `run` now counts.
 */
export async function claimCount(db: D1Database, run: { id: string; day: string; ip_hash: string; counted: number }): Promise<boolean> {
  if (run.counted) return true;
  const mine = await db.prepare('SELECT MIN(rowid) AS r FROM answers WHERE run_id = ?').bind(run.id).first<{ r: number | null }>();
  // another run on this connection that answered before this one did (a run with progress but no answer rows counts as earliest)
  const earlier = await db.prepare(
    `SELECT 1 FROM runs o WHERE o.day = ? AND o.ip_hash = ? AND o.id <> ? AND (o.idx > 0 OR o.finished = 1)
       AND COALESCE((SELECT MIN(a.rowid) FROM answers a WHERE a.run_id = o.id), 0) < ? LIMIT 1`,
  ).bind(run.day, run.ip_hash, run.id, mine?.r ?? Number.MAX_SAFE_INTEGER).first();
  if (earlier) return false;
  const signed = await db.prepare('SELECT 1 FROM leaderboard WHERE day = ? AND ip_hash = ? LIMIT 1').bind(run.day, run.ip_hash).first();
  if (signed) return false;
  await db.prepare('UPDATE runs SET counted = CASE WHEN id = ? THEN 1 ELSE 0 END WHERE day = ? AND ip_hash = ?')
    .bind(run.id, run.day, run.ip_hash).run();
  run.counted = 1;
  return true;
}
