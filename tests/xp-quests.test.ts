import fs from 'node:fs';
import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { loadGame, newGame } from '../src/game.ts';
import { deserialize } from '../src/save/save.ts';
import { addXp, barOf, checkMilestone, initXp, levelOfMile, mileName, mileOf, offerOf, PERKS, perkOf, takePick, tickXp, XP, xpFor } from '../src/progress/xp.ts';
import { claimable, claimChallenge, claimDaily, CRATE_AT, openCrate, progressOf, qsOf, swapChallenge, tickQuests } from '../src/progress/quests.ts';
import { checkLevel } from '../src/economy/dispatch.ts';
import { squareCost } from '../src/track/rules.ts';
import { priceOf } from '../src/buildings/industries.ts';
import { storyHtml } from '../src/ui/story.ts';

const SAVE = 'tests/saves/save-seb-2026-11-21-report20.txt';
const read = () => { const t = fs.readFileSync(SAVE, 'utf8').trim(); return deserialize(zlib.gunzipSync(Buffer.from(t.slice(11), 'base64')).toString('utf8')); };

describe('🏅 Company XP and milestones', () => {
  it('a new game starts at 0 XP, milestone 0', () => {
    const g = newGame(4242), X = initXp(g);
    expect(X.xp).toBe(0); expect(X.m).toBe(0); expect(X.picks).toEqual([]);
  });

  it('the ladder never ends: each milestone needs more XP than the last, and names carry on past twenty', () => {
    for (let m = 1; m < 200; m++) expect(xpFor(m + 1) - xpFor(m)).toBeGreaterThan(xpFor(m) - xpFor(m - 1));
    expect(mileOf(xpFor(57))).toBe(57); expect(mileOf(xpFor(57) - 1)).toBe(56);
    expect(mileName(20)).toBe('The Grand Line'); expect(mileName(21)).toBe('Far Seas I'); expect(mileName(26)).toBe('Far Seas II');
    expect(new Set(Array.from({ length: 100 }, (_, i) => mileName(i + 1))).size).toBe(100);
    expect(levelOfMile(2)).toBe(1); expect(levelOfMile(100)).toBe(9);
  });

  it('new track and uncovered land earn XP once (high-water marks), and a milestone pays its grant and queues a pick', () => {
    const g = newGame(4242), X = initXp(g); tickXp(g);
    const x0 = X.xp; X.c.track = (X.c.track ?? 0) - 50; tickXp(g); // as if 50 squares of track were just laid
    expect(X.xp - x0).toBe(50 * XP.track);
    tickXp(g); expect(X.xp - x0).toBe(50 * XP.track); // nothing twice
    const m0 = g.s.money; addXp(g, xpFor(2) - X.xp); checkLevel(g);
    expect(X.m).toBe(2); expect(X.picks).toEqual([1, 2]); expect(g.s.money).toBe(m0 + 250 + 500);
    expect(g.s.rlv).toBe(1); // milestone 2 gives Railway level 1 (factories and docks)
  });

  it('a pick offers three different rewards and the one taken works', () => {
    const g = newGame(4242), X = initXp(g); addXp(g, xpFor(1)); checkMilestone(g);
    const offer = offerOf(g, X.picks[0]!); expect(new Set(offer).size).toBe(3);
    expect(offerOf(g, X.picks[0]!)).toEqual(offer); // same pick, same offer
    const bad = (Object.keys(PERKS) as (keyof typeof PERKS)[]).find(k => !offer.includes(k))!;
    expect(takePick(g, bad)).toMatch(/not on offer/); expect(takePick(g, offer[0]!)).toBe(''); expect(X.picks).toEqual([]);
    // take track and build perks directly to check they lower prices
    const flat = (() => { for (let i = 0; i < g.world.n * g.world.n; i++) { const c = squareCost(g, i); if (c === 100 || typeof c === 'number' && c > 0 && c < 200) return i; } return -1; })();
    X.perk = {}; const c0 = squareCost(g, flat) as number, p0 = priceOf(g, 'wood');
    X.perk.track = 2; X.perk.build = 1;
    expect(squareCost(g, flat)).toBe(Math.round(c0 * 0.8)); expect(priceOf(g, 'wood')).toBeLessThan(p0);
    X.perk.track = 99; expect(perkOf(g, 'track')).toBe(PERKS.track.max); // capped
    expect(offerOf(g, 77)).not.toContain('track'); // a perk at its cap is not offered again
  });

  it('his Nov 21 save starts with the XP its railway already earned and keeps its Railway level', () => {
    const g = loadGame(read()), L = g.s.rlv ?? 0, X = initXp(g);
    expect(X.m).toBeGreaterThanOrEqual(L * 2); expect(levelOfMile(X.m)).toBeGreaterThanOrEqual(L);
    expect(X.picks.length).toBe(1);
    const m0 = X.m; tickXp(g); checkLevel(g); expect(X.m).toBe(m0); expect(g.s.rlv).toBe(L);
    const B = barOf(g); expect(B.f).toBeGreaterThanOrEqual(0); expect(B.f).toBeLessThan(1);
    console.log(`Nov 21 save: milestone ${X.m} (${mileName(X.m)}), ${Math.round(X.xp)} XP, Railway level ${L}`);
  });
});

describe('📜 challenges and the daily timetable', () => {
  it('three different challenges are always open; a finished one is claimed for XP and money and replaced', () => {
    const g = newGame(4242); tickQuests(g);
    const S = qsOf(g); expect(S.ch).toHaveLength(3); expect(new Set(S.ch.map(q => q.ty)).size).toBe(3);
    const q = S.ch[0]!; expect(progressOf(g, q).done).toBe(false); expect(claimChallenge(g, 0)).toMatch(/Not finished/);
    q.base -= q.need; // as if it were done
    expect(progressOf(g, q).done).toBe(true); expect(claimable(g)).toBe(1);
    const m0 = g.s.money, x0 = initXp(g).xp;
    expect(claimChallenge(g, 0)).toBe(''); expect(g.s.money).toBe(m0 + q.cash); expect(initXp(g).xp).toBeGreaterThan(x0);
    expect(S.ch[0]).not.toBe(q); expect(S.ch).toHaveLength(3);
  });

  it('a free swap every ten minutes', () => {
    const g = newGame(4242); tickQuests(g);
    expect(swapChallenge(g, 1)).toBe(''); expect(swapChallenge(g, 1)).toMatch(/Next free swap in 10 min/);
    g.s.t += 600; expect(swapChallenge(g, 1)).toBe('');
  });

  it('the daily timetable has five tasks a day; claimed tasks fill the week, and the last crate is a pick', () => {
    const g = newGame(4242); g.today = '2026-12-22'; g.week = '2026-12-21'; tickQuests(g);
    const S = qsOf(g); expect(S.day!.tasks).toHaveLength(5);
    const t = S.day!.tasks[0]!; t.base -= t.need;
    expect(claimDaily(g, 0)).toBe(''); expect(claimDaily(g, 0)).toMatch(/Already/); expect(S.week!.done).toBe(1);
    expect(openCrate(g)).toMatch(/more daily tasks/);
    S.week!.done = CRATE_AT(4);
    for (let k = 0; k < 5; k++) expect(openCrate(g)).toBe('');
    expect(openCrate(g)).toMatch(/Every crate/);
    expect(initXp(g).picks.length).toBeGreaterThanOrEqual(1);
    g.today = '2026-12-23'; tickQuests(g); expect(S.day!.key).toBe('2026-12-23'); expect(S.week!.done).toBe(CRATE_AT(4)); // same week
    g.week = '2026-12-28'; tickQuests(g); expect(S.week!.done).toBe(0);
  });

  it('the quest card pages draw without errors', () => {
    const g = loadGame(read()); g.today = '2026-12-22'; g.week = '2026-12-21'; tickQuests(g);
    for (const p of ['', 'chal', 'daily', 'mile', 'pick']) { const h = storyHtml(g, p); expect(h.length).toBeGreaterThan(100); expect(h).not.toMatch(/undefined|NaN/); }
  });
});
