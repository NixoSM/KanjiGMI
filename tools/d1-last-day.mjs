// Reads `wrangler d1 execute --json` output of `SELECT MAX(day) AS last FROM days` and prints the day (or nothing).
let s = '';
process.stdin.on('data', (c) => (s += c)).on('end', () => {
  const j = JSON.parse(s.slice(s.indexOf('[')));
  process.stdout.write(j[0]?.results?.[0]?.last ?? '');
});
