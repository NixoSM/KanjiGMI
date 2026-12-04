import atlas from './atlas.json';
import { setAtlas } from './glyphs';
import { start, answer, next, HttpError, type Env } from './run';
import { stats, postBoard, getBoard, health } from './board';

setAtlas(atlas as Record<string, string>);

export type { Env };

function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...extra },
  });
}

export default {
  async fetch(req: Request, env: Env, _ctx?: ExecutionContext): Promise<Response> {
    const now = env.NOW_OVERRIDE ? Number(env.NOW_OVERRIDE) : Date.now();
    const { pathname } = new URL(req.url);
    try {
      if (req.method === 'POST' && pathname === '/api/run/start') {
        const { body, setCookie } = await start(req, env, now);
        return json(body, 200, setCookie ? { 'set-cookie': setCookie } : {});
      }
      if (req.method === 'POST' && pathname === '/api/run/answer') return json(await answer(req, env, now));
      if (req.method === 'POST' && pathname === '/api/run/next') return json(await next(req, env, now));
      if (req.method === 'GET' && pathname === '/api/day/stats') return json(await stats(req, env, now));
      if (req.method === 'POST' && pathname === '/api/leaderboard') return json(await postBoard(req, env));
      if (req.method === 'GET' && pathname === '/api/leaderboard') return json(await getBoard(req, env, now));
      if (req.method === 'GET' && pathname === '/api/health') return json(await health(env, now));
      return json({ error: 'not found' }, 404);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'server error' }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
