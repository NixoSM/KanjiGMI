import type { RunState, AnswerResult, Submission, QuestionView } from '../../shared/types';

export class ApiError extends Error { constructor(public status: number, msg: string) { super(msg); } }

async function req<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method, credentials: 'same-origin',
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (json as { error?: string }).error ?? res.statusText);
  return json as T;
}

import type { Place } from './i18n';
export interface Stats { day: string; n: number; hard?: number; histogram: number[]; mine?: Place & { score: number; counted: boolean } }
export interface Board { top: { nick: string; score: number; hard?: boolean }[]; me?: { rank: number; score: number } }

export const api = {
  start: (hard = false) => req<RunState>('POST', '/api/run/start', { hard }),
  next: (runId: string) => req<QuestionView>('POST', '/api/run/next', { runId }),
  answer: (runId: string, index: number, pick: Submission & { lazy?: boolean }) =>
    req<AnswerResult>('POST', '/api/run/answer', { runId, index, ...pick }),
  stats: (day: string) => req<Stats>('GET', `/api/day/stats?day=${day}`),
  board: (day: string) => req<Board>('GET', `/api/leaderboard?day=${day}`),
  sign: (runId: string, nick: string) => req<{ ok: true }>('POST', '/api/leaderboard', { runId, nick }),
};
