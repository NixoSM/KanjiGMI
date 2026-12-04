import { env } from 'cloudflare:test';
import worker from '../../worker/src/index';
import { BANDS, dayKey } from '../../shared/rules';
import type { Item, QType, Submission } from '../../shared/types';
import { toRomaji } from '../../shared/romaji';

export const T0 = Date.parse('2026-12-10T03:00:00Z'); // 12:00 JST
export const DAY = dayKey(T0);

/** 20 items following BANDS. Index 0 is 心/こころ (two こ), index 8 is a band-5 bunyomi. */
export function items(): Item[] {
  const types: QType[] = ['yomi', 'kaki', 'hub', 'yomi', 'kaki', 'hub', 'yomi', 'kaki', 'bunyomi', 'yomi', 'kaki', 'hub', 'yomi', 'kaki', 'bunyomi', 'yomi', 'hub', 'kaki', 'yomi', 'bunyomi'];
  return BANDS.map((band, i) => {
    const id = `t-${i}`;
    const t = types[i];
    if (t === 'yomi') return { id, band, type: t, prompt: '心', answer: 'こころ', decoys: ['そ', 'あ', 'か', 'ま'] };
    if (t === 'kaki') return { id, band, type: t, prompt: 'こころ', answer: '心', decoys: ['子', '太', '山'], kanji: [...'子太山木林空海女目口手足'] };
    if (t === 'hub') return { id, band, type: t, prompt: '', hub: ['□林', '□空', '海□', '木□'], answer: '森', decoys: ['子', '太', '山', '木', '林', '空', '海'] };
    return { id, band, type: t, prompt: 'あさの森はしずかだ。', target: [3, 4], answer: 'もり', decoys: ['な', 'は', 'ら', 'り'] };
  }) as Item[];
}

export async function seed() {
  const db = (env as any).DB as D1Database;
  await db.batch([
    db.prepare('DELETE FROM items'), db.prepare('DELETE FROM days'), db.prepare('DELETE FROM runs'),
    db.prepare('DELETE FROM answers'), db.prepare('DELETE FROM qstats'), db.prepare('DELETE FROM leaderboard'),
  ]);
  const its = items();
  await db.batch([
    ...its.map((it) => db.prepare('INSERT INTO items(id, data) VALUES (?, ?)').bind(it.id, JSON.stringify(it))),
    db.prepare('INSERT INTO days(day, items) VALUES (?, ?)').bind(DAY, JSON.stringify(its.map((i) => i.id))),
  ]);
}

export interface Client { pid?: string; ip: string; now: number }

export async function call(c: Client, method: string, path: string, body?: unknown, vars: Record<string, string> = {}): Promise<{ status: number; json: any; text: string }> {
  const headers: Record<string, string> = { 'CF-Connecting-IP': c.ip, 'content-type': 'application/json' };
  if (c.pid) headers.cookie = `pid=${c.pid}`;
  const req = new Request(`https://x.test${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const res = await worker.fetch(req, { ...(env as any), NOW_OVERRIDE: String(c.now), ...vars }, {} as ExecutionContext);
  const set = res.headers.get('set-cookie');
  const m = set && /pid=([^;]+)/.exec(set);
  if (m) c.pid = m[1];
  const text = await res.text();
  let json: any; try { json = JSON.parse(text); } catch { json = undefined; }
  return { status: res.status, json, text };
}

/** Tile ids that spell `answer`, given the tile chars the test knows from the item. */
export function correctTiles(q: any, answer: string, decode: (id: string) => string): string[] {
  const free = new Set<string>(q.tiles.map((t: any) => t.id));
  return [...answer].map((ch) => { const id = [...free].find((i) => decode(i) === ch)!; free.delete(id); return id; });
}

/** The private state of the run's current question, read from the database (tests only). */
export async function stateOf(runId: string): Promise<{ tiles?: string[]; choices?: number[]; typed?: boolean; match?: number[] }> {
  const db = (env as any).DB as D1Database;
  const r = await db.prepare('SELECT q_state FROM runs WHERE id = ?').bind(runId).first<{ q_state: string }>();
  return JSON.parse(r!.q_state);
}

/** A correct submission for the run's current question. */
export async function rightAnswer(runId: string, it: Item): Promise<Submission> {
  const st = await stateOf(runId);
  if (st.choices) return { choice: `c${st.choices.indexOf(0)}` };
  if (st.typed) return { typed: toRomaji(it.answer) };
  const free = st.tiles!.map((ch, i) => ({ ch, id: `t${i}` }));
  return { tiles: [...it.answer].map((ch) => free.splice(free.findIndex((f) => f.ch === ch), 1)[0].id) };
}

export async function wrongAnswer(runId: string, it: Item): Promise<Submission> {
  const st = await stateOf(runId);
  if (st.choices) return { choice: `c${st.choices.indexOf(1)}` };
  if (st.typed) return { typed: 'xxx' };
  const i = st.tiles!.findIndex((ch) => !it.answer.includes(ch));
  return { tiles: [`t${i}`] };
}
