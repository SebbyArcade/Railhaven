import type { Game } from '../state.ts';
import { hash } from '../core/rng.ts';
import { say } from '../core/news.ts';
import { stepOf, townLinked } from '../economy/towns.ts';
import { reachedIslands } from './missions.ts';
import { type PerkKey, PERKS, perkOf } from './perks.ts';
export * from './perks.ts';

/**
 * Company XP and milestones (Sébastien, 2026-12-22: "an overall XP like Cities: Skylines 2, the more you progress the
 * more you unlock", and the game must stay endless). Everything you do earns XP; each milestone unlocks things, pays a
 * grant and offers a pick of 1 of 3 rewards. Milestones never run out: past the named twenty they carry on forever.
 * XP comes from high-water marks of what the railway has done, so removing and rebuilding never earns twice.
 */

/** What earns XP, per unit. */
export const XP = {
  track: 2,          // each square of track (the most the railway ever had)
  fog: 0.1,          // each square uncovered
  town: 100,         // each town joined to the railway
  island: 500,       // each island reached (Ashford Isle not counted)
  grow: 50,          // × the new size number when a town grows (Village 100, Town 150...)
  order: 40,         // each order filled
  load: 3,           // each train load delivered
  ship: 5,           // each ship load delivered
} as const;

/** Total XP needed to reach milestone m. Grows a little faster each time, and never stops. */
export const xpFor = (m: number) => m <= 0 ? 0 : 150 * m + 100 * m * m;
export const mileOf = (xp: number) => { let m = 0; while (xpFor(m + 1) <= xp) m++; return m; };

export const MILESTONES = ['Branch Line', 'Country Railway', 'Market Line', 'Harbour Charter', 'Tunnel Works', 'Island Hopper', 'Iron Road', 'Express Era',
  'Bridge Builders', 'Regional Railway', 'Oil and Steam', 'Long Trains', 'Textile Towns', 'Deep Water', 'Grand Works', 'Diesel Age', 'Expedition Fleet',
  'Metropolis Line', 'Electric Age', 'The Grand Line'];
const FAR = ['Far Seas', 'Distant Shores', 'Open Ocean', 'Endless Line', 'New Horizons'];
const ROMAN = (n: number) => { const r: [number, string][] = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]; let s = ''; for (const [v, c] of r) while (n >= v) { s += c; n -= v; } return s; };
/** A milestone's name: twenty named ones, then the far seas, numbered, for ever. */
export function mileName(m: number): string {
  if (m <= 0) return 'New Company';
  if (m <= MILESTONES.length) return MILESTONES[m - 1]!;
  const k = m - MILESTONES.length - 1; return `${FAR[k % FAR.length]} ${ROMAN(Math.floor(k / FAR.length) + 1)}`;
}

/** The Railway level (what unlocks factories, docks, bigger buildings, faster engines...) that a milestone gives. */
export const levelOfMile = (m: number) => Math.min(9, Math.floor(m / 2));
/** The milestone that gives a Railway level. */
export const mileOfLevel = (L: number) => L * 2;
/** One-off grant paid on reaching a milestone. */
export const grantOf = (m: number) => 250 * m;

export const cashPick = (m: number) => Math.round((1000 + 400 * m) / 50) * 50;

export interface XpState {
  xp: number;
  /** milestone reached */
  m: number;
  /** high-water marks counted so far */
  c: Record<string, number>;
  /** picks waiting to be chosen (the milestone each was earned at) */
  picks: number[];
  /** perk stacks chosen */
  perk: Partial<Record<PerkKey, number>>;
  /** extra XP from quests and missions (already in xp, kept for the report) */
  bonus?: number;
}
export const xpOf = (g: Game): XpState | undefined => g.s.xps;

function fogCount(g: Game): number {
  let n = 0; const f = g.s.fog;
  for (let i = 0; i < f.length; i++) { let b = f[i]!; while (b) { b &= b - 1; n++; } }
  return n;
}
const sizeXp = (step: number) => { let s = 0; for (let k = 1; k <= step; k++) s += XP.grow * (k + 1); return s; };

/** What the railway has done, as counts (the high-water marks XP is measured from). */
export function counts(g: Game): Record<string, number> {
  const towns = g.s.sites.filter(t => t.kind === 'town');
  return {
    track: g.track.size,
    fog: fogCount(g),
    town: towns.filter(t => t.id !== 0 && townLinked(g, t)).length,
    island: reachedIslands(g).size - 1,
    grow: towns.reduce((s, t) => s + sizeXp(stepOf(t)), 0) / XP.grow, // in grow units
    order: g.s.orders ?? 0,
    load: g.s.loads ?? 0,
    ship: g.s.shipLoads ?? 0,
  };
}
const xpFromCounts = (c: Record<string, number>) => Object.entries(c).reduce((s, [k, v]) => s + (XP[k as keyof typeof XP] ?? 0) * v, 0);

/** Start XP for this game: a new game starts at 0; an older save starts with the XP its railway has already earned. */
export function initXp(g: Game): XpState {
  if (g.s.xps) return g.s.xps;
  const c = counts(g), xp = Math.floor(xpFromCounts(c)), m = mileOf(xp);
  // an older save keeps the Railway level it had: the milestone is at least the one that gives it
  const mm = Math.max(m, mileOfLevel(g.s.rlv ?? 0));
  g.s.xps = { xp: Math.max(xp, xpFor(mm)), m: mm, c, picks: mm > 0 ? [mm] : [], perk: {} };
  return g.s.xps;
}

/** Add XP (quests, missions): the Company Charter perk adds its share. Milestones are checked on the next tick. */
export function addXp(g: Game, n: number, why?: string) {
  const X = initXp(g), v = Math.round(n * (1 + perkOf(g, 'xp')));
  X.xp += v; X.bonus = (X.bonus ?? 0) + v;
  if (why) say(g, `⭐ +${v} XP · ${why}`);
  checkMilestone(g);
}

const XP_NEWS: Record<string, (d: number) => string> = {
  town: d => d === 1 ? 'a town joined your railway' : `${d} towns joined your railway`,
  island: () => 'a new island reached',
};

/** Once a second: count what is new since last time and turn it into XP. */
export function tickXp(g: Game) {
  const X = initXp(g), now = counts(g), mul = 1 + perkOf(g, 'xp');
  let got = 0;
  for (const [k, v] of Object.entries(now)) {
    const was = X.c[k] ?? 0; if (v <= was) continue;
    const d = v - was, xp = d * (XP[k as keyof typeof XP] ?? 0) * mul;
    X.c[k] = v; got += xp;
    if (XP_NEWS[k]) say(g, `⭐ +${Math.round(xp)} XP · ${XP_NEWS[k]!(d)}`);
  }
  X.xp += got;
  if (X.xp >= xpFor(X.m + 1)) checkMilestone(g);
}

/** New milestones reached: pay the grant, raise the Railway level they give, queue a pick. */
export function checkMilestone(g: Game) {
  const X = initXp(g), m = mileOf(Math.floor(X.xp));
  while (X.m < m) {
    X.m++;
    const grant = grantOf(X.m); g.s.money += grant; g.s.earned = (g.s.earned ?? 0) + grant;
    X.picks.push(X.m);
    say(g, `🏅 Milestone ${X.m}: ${mileName(X.m)}! +$${grant.toLocaleString('en-US')} · pick a reward`);
  }
}

/** The three rewards offered for a pick (seeded, so the same pick always offers the same three). */
export function offerOf(g: Game, at: number): PerkKey[] {
  const keys = (Object.keys(PERKS) as PerkKey[]).filter(k => k === 'cash' || perkOf(g, k) < PERKS[k].max - 1e-9);
  const out: PerkKey[] = [], pool = keys.slice();
  for (let i = 0; out.length < 3 && pool.length; i++) {
    const j = Math.floor(hash(g.s.seed % 9973, at * 31 + i, 811) * pool.length) % pool.length;
    out.push(pool.splice(j, 1)[0]!);
  }
  return out;
}

/** Take one of the offered rewards. Returns why not, or '' when taken. */
export function takePick(g: Game, k: PerkKey): string {
  const X = initXp(g), at = X.picks[0];
  if (at === undefined) return 'No reward to pick right now';
  if (!offerOf(g, at).includes(k)) return 'That reward is not on offer';
  X.picks.shift();
  if (k === 'cash') { const v = cashPick(at); g.s.money += v; g.s.earned = (g.s.earned ?? 0) + v; }
  else X.perk[k] = (X.perk[k] ?? 0) + 1;
  return '';
}

/** Where the bar stands: milestone, XP into it, XP it needs. */
export function barOf(g: Game) {
  const X = initXp(g), lo = xpFor(X.m), hi = xpFor(X.m + 1);
  return { m: X.m, name: mileName(X.m), next: mileName(X.m + 1), xp: Math.floor(X.xp), lo, hi, f: Math.min(1, Math.max(0, (X.xp - lo) / (hi - lo))) };
}
