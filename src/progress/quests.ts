import type { Game } from '../state.ts';
import { hash } from '../core/rng.ts';
import { stepOf } from '../economy/towns.ts';
import { reachedIslands } from './missions.ts';
import { addXp, initXp } from './xp.ts';

/**
 * 📜 Challenges and the daily timetable (Sébastien, 2026-12-22: "constant quests, challenges, events, like in idle games:
 * deliver n resources, travel n distance, build x, connect n cities"; his DragonScape Idle video showed dailies with a
 * week of crates and Claim buttons). Three challenges are always open; finishing one gives a Claim button, and a new
 * one takes its place. The daily timetable has five small tasks a day and a week bar with five crates.
 * Nothing is ever lost by missing one.
 */

export type QuestTy = 'goods' | 'track' | 'town' | 'fog' | 'dist' | 'build' | 'grow' | 'order' | 'island';
export interface Quest { ty: QuestTy; base: number; need: number; xp: number; cash: number; claimed?: boolean }
export interface QuestState {
  ch: Quest[];
  /** challenges made so far (seeds the next), game time of the last free swap */
  n: number; swapAt?: number;
  /** today's timetable: the day it belongs to and its tasks */
  day?: { key: string; tasks: Quest[] };
  /** this week: its Monday, tasks claimed, crates opened */
  week?: { key: string; done: number; crates: number };
}

const Q: Record<QuestTy, { icon: string; text: (n: number) => string; need: number; xp: number; grow?: number }> = {
  goods: { icon: '📦', text: n => `Deliver ${n} goods`, need: 150, xp: 120 },
  track: { icon: '🛤', text: n => `Lay ${n} squares of track`, need: 30, xp: 80 },
  town: { icon: '🔗', text: n => n === 1 ? 'Join 1 more town to your railway' : `Join ${n} more towns to your railway`, need: 1, xp: 150, grow: 0.15 },
  fog: { icon: '🌫', text: n => `Uncover ${n} squares of fog`, need: 300, xp: 80 },
  dist: { icon: '🚂', text: n => `Trains travel ${n} squares in all`, need: 600, xp: 100 },
  build: { icon: '🏗', text: n => n === 1 ? 'Build 1 new building' : `Build ${n} new buildings`, need: 2, xp: 100, grow: 0.1 },
  grow: { icon: '🏘', text: n => n === 1 ? 'Grow a town (tap ⬆ when its order is filled)' : `Grow towns ${n} times`, need: 1, xp: 120, grow: 0.15 },
  order: { icon: '📋', text: n => n === 1 ? 'Fill 1 town order' : `Fill ${n} town orders`, need: 2, xp: 120, grow: 0.1 },
  island: { icon: '🏝', text: () => 'Reach a new island', need: 1, xp: 300, grow: 0 },
};
export const questIcon = (q: Quest) => Q[q.ty].icon;
export const questText = (q: Quest) => Q[q.ty].text(q.need);

export const CHALLENGES = 3, SWAP_EVERY = 600, DAILY = 5, CRATES = 5;
/** Tasks claimed for each crate of the week (5 a day, 7 days: the last crate at 35). */
export const CRATE_AT = (k: number) => 7 * (k + 1);

/** The count each kind of quest measures (high-water marks where the railway could go back down). */
export function countOf(g: Game, ty: QuestTy): number {
  const c = initXp(g).c;
  switch (ty) {
    case 'goods': return Math.floor(g.s.goods ?? 0);
    case 'track': return c.track ?? 0;
    case 'town': return c.town ?? 0;
    case 'fog': return c.fog ?? 0;
    case 'dist': return Math.floor(g.s.dist ?? 0);
    case 'build': return (g.s.buildings ?? []).length;
    case 'grow': return g.s.sites.reduce((s, t) => s + (t.kind === 'town' ? stepOf(t) : 0), 0);
    case 'order': return g.s.orders ?? 0;
    case 'island': return reachedIslands(g).size;
  }
}
export function progressOf(g: Game, q: Quest) { const got = Math.max(0, Math.min(q.need, countOf(g, q.ty) - q.base)); return { got, need: q.need, f: got / q.need, done: got >= q.need }; }

export const qsOf = (g: Game): QuestState => (g.s.qs ??= { ch: [], n: 0 });

/** A quest of this kind sized for where the railway is now (milestone m); `scale` makes daily tasks smaller. */
function make(g: Game, ty: QuestTy, scale = 1, reward = 1): Quest {
  const m = initXp(g).m, f = 1 + m / 4, D = Q[ty];
  const grow = D.grow ?? 1, raw = D.need * (1 + (f - 1) * grow) * scale;
  const need = D.need <= 3 ? Math.max(1, Math.round(raw)) : Math.max(5, Math.round(raw / 5) * 5);
  const xp = Math.round(D.xp * f * reward / 5) * 5;
  return { ty, base: countOf(g, ty), need, xp, cash: reward >= 1 ? Math.round(xp * 8 / 50) * 50 : 0 };
}
/** Kinds that make sense right now. */
function kinds(g: Game): QuestTy[] {
  const out: QuestTy[] = ['goods', 'track', 'fog', 'dist', 'build', 'order', 'town', 'grow'];
  if ((g.s.rlv ?? 0) >= 1) out.push('island'); // docks come with Railway level 1
  return out;
}
function pickTy(g: Game, n: number, not: QuestTy[]): QuestTy {
  const pool = kinds(g).filter(k => !not.includes(k));
  return pool[Math.floor(hash(g.s.seed % 9973, n * 17 + 3, 4099) * pool.length) % pool.length] ?? 'goods';
}

const dayHash = (key: string) => { let h = 0; for (const c of key) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };

/** Once a second: keep three challenges open and start a new daily timetable when the day changes. */
export function tickQuests(g: Game) {
  const S = qsOf(g);
  while (S.ch.length < CHALLENGES) { S.ch.push(make(g, pickTy(g, S.n, S.ch.map(q => q.ty)))); S.n++; }
  const today = g.today;
  if (today && S.day?.key !== today) {
    const tasks: Quest[] = [], h = dayHash(today) + g.s.seed;
    for (let i = 0; tasks.length < DAILY && i < 40; i++) {
      const pool = kinds(g).filter(k => k !== 'island' && !tasks.some(t => t.ty === k));
      tasks.push(make(g, pool[Math.floor(hash(h % 9973, i, 7177) * pool.length) % pool.length]!, 0.5, 0.5));
    }
    S.day = { key: today, tasks };
  }
  if (g.week && S.week?.key !== g.week) S.week = { key: g.week, done: 0, crates: 0 };
}

/** Claim a finished challenge: its XP and money, then a new challenge takes its place. */
export function claimChallenge(g: Game, i: number): string {
  const S = qsOf(g), q = S.ch[i]; if (!q) return 'That challenge is gone';
  if (!progressOf(g, q).done) return 'Not finished yet';
  g.s.money += q.cash; g.s.earned = (g.s.earned ?? 0) + q.cash;
  addXp(g, q.xp);
  S.ch[i] = make(g, pickTy(g, S.n, S.ch.map(x => x.ty))); S.n++;
  return '';
}

/** Swap a challenge for another one: free every ten minutes of play. */
export function swapWait(g: Game): number { const S = qsOf(g); return S.swapAt === undefined ? 0 : Math.max(0, SWAP_EVERY - (g.s.t - S.swapAt)); }
export function swapChallenge(g: Game, i: number): string {
  const S = qsOf(g), q = S.ch[i]; if (!q) return 'That challenge is gone';
  const w = swapWait(g); if (w > 0) return `Next free swap in ${Math.ceil(w / 60)} min`;
  S.ch[i] = make(g, pickTy(g, S.n, S.ch.map(x => x.ty))); S.n++; S.swapAt = g.s.t;
  return '';
}

/** Claim a finished daily task: its XP, and one step on the week bar. */
export function claimDaily(g: Game, i: number): string {
  const S = qsOf(g), q = S.day?.tasks[i]; if (!q) return 'That task is gone';
  if (q.claimed) return 'Already claimed';
  if (!progressOf(g, q).done) return 'Not finished yet';
  q.claimed = true; addXp(g, q.xp);
  if (S.week) S.week.done++;
  return '';
}

/** What a week crate holds: XP and money, and the last one a pick of 1 of 3 rewards. */
export function crateOf(g: Game, k: number) { const m = initXp(g).m; return { xp: Math.round((100 + 50 * k) * (1 + m / 4) / 5) * 5, cash: Math.round((800 + 400 * k) * (1 + m / 6) / 50) * 50, pick: k === CRATES - 1 }; }
export function openCrate(g: Game): string {
  const S = qsOf(g), w = S.week; if (!w) return 'No week running';
  const k = w.crates; if (k >= CRATES) return 'Every crate this week is open';
  if (w.done < CRATE_AT(k)) return `${CRATE_AT(k) - w.done} more daily tasks to open it`;
  const c = crateOf(g, k); w.crates++;
  g.s.money += c.cash; g.s.earned = (g.s.earned ?? 0) + c.cash; addXp(g, c.xp);
  if (c.pick) { const X = initXp(g); X.picks.push(X.m + 1000 * (1 + dayHash(w.key) % 97)); } // a pick of its own (seeded by the week)
  return '';
}

/** How many quests wait for a tap on Claim (for the badge). */
export function claimable(g: Game): number {
  const S = qsOf(g);
  let n = S.ch.filter(q => progressOf(g, q).done).length + (S.day?.tasks.filter(q => !q.claimed && progressOf(g, q).done).length ?? 0);
  if (S.week && S.week.crates < CRATES && S.week.done >= CRATE_AT(S.week.crates)) n++;
  return n + (initXp(g).picks.length);
}
