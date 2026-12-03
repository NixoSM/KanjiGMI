// Reads `wrangler d1 list --json` on stdin and prints the kanji-classroom database id (or nothing).
let s = '';
process.stdin.on('data', (c) => (s += c)).on('end', () => {
  const list = JSON.parse(s.slice(s.indexOf('[')));
  const db = list.find((d) => d.name === 'kanji-classroom');
  process.stdout.write(db ? (db.uuid ?? db.id ?? '') : '');
});
