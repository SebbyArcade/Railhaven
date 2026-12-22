import type { Game } from '../state.ts';
import { UNLOCKS } from '../economy/dispatch.ts';
import { barOf, cashPick, initXp, levelOfMile, mileName, offerOf, PERKS, perkOf, type PerkKey, XP, xpFor, grantOf } from '../progress/xp.ts';
import { claimable, CRATE_AT, crateOf, CRATES, progressOf, qsOf, questIcon, questText, swapWait } from '../progress/quests.ts';
import { fmtMoney } from './hud.ts';

const bar = (f: number, col: string) => `<div class="bar"><i style="width:${Math.round(Math.min(1, Math.max(0, f)) * 100)}%;background:${col}"></i></div>`;
const num = (n: number) => Math.round(n).toLocaleString('en-US');

/** The tabs along the top of the 📜 Quests card. */
export function questTabs(g: Game, page: string): string {
  const S = qsOf(g), chDone = S.ch.filter(q => progressOf(g, q).done).length;
  const dDone = (S.day?.tasks.filter(q => !q.claimed && progressOf(g, q).done).length ?? 0) + (S.week && S.week.crates < CRATES && S.week.done >= CRATE_AT(S.week.crates) ? 1 : 0);
  const picks = initXp(g).picks.length;
  const t = (p: string, label: string, n: number) => `<button class="qtab${page === p ? ' on' : ''}" data-act="page" data-page="${p}">${label}${n ? `<i>${n}</i>` : ''}</button>`;
  return `<div class="qtabs">${t('', '📜 Story', 0)}${t('chal', '🎯 Challenges', chDone)}${g.today ? t('daily', '📅 Daily', dDone) : ''}${t('mile', '🏅 Milestones', picks)}</div>`;
}

/** 🎯 Three challenges, each with its bar, reward and a Claim button once done. */
export function challengesHtml(g: Game): string {
  const S = qsOf(g), w = swapWait(g);
  let h = `<div class="note">🎯 A new challenge appears as soon as you claim one. ${w > 0 ? `Next free swap in ${Math.ceil(w / 60)} min.` : 'You can swap one for free every 10 minutes.'}</div>`;
  S.ch.forEach((q, i) => {
    const p = progressOf(g, q);
    h += `<div class="row q${p.done ? ' ok' : ''}"><b class="ico">${questIcon(q)}</b><div class="grow"><div class="line"><span>${questText(q)}</span><span>${num(p.got)} / ${num(p.need)}</span></div>${bar(p.f, p.done ? '#5cc46a' : '#e8a33c')}`
      + `<div class="qrew"><span class="chip2 gold">⭐ ${q.xp} XP</span><span class="chip2">💰 ${fmtMoney(q.cash)}</span></div></div>`
      + (p.done ? `<button class="claim" data-act="claimch" data-i="${i}">Claim</button>` : `<button class="mini" data-act="swapch" data-i="${i}" ${w > 0 ? 'disabled' : ''}>⇄ Swap</button>`) + `</div>`;
  });
  return h;
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** 📅 Today's five tasks and the week's five crates. */
export function dailyHtml(g: Game): string {
  const S = qsOf(g), w = S.week, day = S.day;
  if (!day || !w) return `<div class="note">📅 The daily timetable starts in a moment…</div>`;
  const pct = Math.min(1, w.done / CRATE_AT(CRATES - 1));
  let h = `<div class="week"><div class="line"><b>This week</b><span>${w.done} / ${CRATE_AT(CRATES - 1)} tasks</span></div><div class="wtrack">${bar(pct, 'linear-gradient(90deg,#e8a33c,#ffd27a)')}<div class="crates">`;
  for (let k = 0; k < CRATES; k++) {
    const open = k < w.crates, ready = !open && k === w.crates && w.done >= CRATE_AT(k), c = crateOf(g, k);
    h += `<button class="crate${open ? ' open' : ready ? ' ready' : ''}" data-act="crate" ${ready ? '' : 'disabled'} title="${c.pick ? 'A pick of 1 of 3 rewards' : `${c.xp} XP and ${fmtMoney(c.cash)}`}">${open ? '✅' : c.pick ? '🎁' : '📦'}<small>${CRATE_AT(k)}</small></button>`;
  }
  h += `</div></div><small>Each crate holds XP and money. The last one is a pick of 1 of 3 rewards.</small></div>`;
  const dow = (new Date(day.key + 'T12:00:00').getDay() + 6) % 7;
  h += `<div class="days">${DAYS.map((d, i) => `<span class="${i < dow ? 'past' : i === dow ? 'now' : 'later'}">${i > dow ? '🔒 ' : ''}${d}</span>`).join('')}</div>`;
  day.tasks.forEach((q, i) => {
    const p = progressOf(g, q);
    h += `<div class="row q${q.claimed ? ' done' : p.done ? ' ok' : ''}"><b class="ico">${questIcon(q)}</b><div class="grow"><div class="line"><span>${questText(q)}</span><span>${num(p.got)} / ${num(p.need)}</span></div>${bar(p.f, p.done ? '#5cc46a' : '#e8a33c')}<div class="qrew"><span class="chip2 gold">⭐ ${q.xp} XP</span><span class="chip2">📦 +1 week</span></div></div>`
      + (q.claimed ? `<span class="claimed">✓ Claimed</span>` : p.done ? `<button class="claim" data-act="claimday" data-i="${i}">Claim</button>` : '') + `</div>`;
  });
  return h + `<small class="why">New tasks every day. Missing a day only means fewer crates this week.</small>`;
}

/** 🏅 The milestone ladder: where you are, what comes next, perks you picked. */
export function milestonesHtml(g: Game): string {
  const X = initXp(g), B = barOf(g);
  let h = '';
  if (X.picks.length) h += `<button class="act gold" data-act="page" data-page="pick">🎁 Pick your reward${X.picks.length > 1 ? `s (${X.picks.length})` : ''} ›</button>`;
  h += `<div class="mbig"><div class="medal">${B.m}</div><div class="grow"><b>${B.name}</b><div class="line"><span>Next: ${B.next}</span><span>${num(B.xp)} / ${num(B.hi)} XP</span></div>${bar(B.f, 'linear-gradient(90deg,#e8a33c,#ffd27a)')}</div></div>`;
  h += `<h3>Coming up</h3>`;
  for (let m = B.m + 1; m <= B.m + 4; m++) {
    const L = levelOfMile(m), newL = L > levelOfMile(m - 1);
    h += `<div class="row"><b class="ico">🏅</b><div class="grow"><div class="line"><span>${m} · ${mileName(m)}</span><span>${num(xpFor(m))} XP</span></div><small>${newL ? `⭐ Railway level ${L}${UNLOCKS[L] ? `: ${UNLOCKS[L]}` : ''} · ` : ''}💰 ${fmtMoney(grantOf(m))} · 🎁 pick 1 of 3</small></div></div>`;
  }
  h += `<small class="why">Milestones never run out: past the twentieth they carry on into the far seas.</small>`;
  const owned = (Object.keys(PERKS) as PerkKey[]).filter(k => k !== 'cash' && (X.perk[k] ?? 0) > 0);
  if (owned.length) {
    h += `<h3>Your perks</h3><div class="chips">`;
    for (const k of owned) h += `<span class="chip2 ok">${PERKS[k].icon} ${PERKS[k].name} · ${Math.round(perkOf(g, k) * 100)}%</span>`;
    h += `</div>`;
  }
  h += `<h3>How you earn XP</h3><div class="chips">`
    + `<span class="chip2">🔗 Join a town ${XP.town}</span><span class="chip2">🏝 Reach an island ${XP.island}</span><span class="chip2">🏘 Grow a town ${XP.grow * 2}+</span><span class="chip2">📋 Fill an order ${XP.order}</span>`
    + `<span class="chip2">🛤 Track ${XP.track} a square</span><span class="chip2">🌫 Uncover 10 squares 1</span><span class="chip2">📦 Train load ${XP.load}</span><span class="chip2">🎯 Quests and missions</span></div>`;
  return h;
}

/** 🎁 Pick 1 of 3 rewards for a milestone (or the week's last crate). */
export function pickHtml(g: Game): string {
  const X = initXp(g), at = X.picks[0];
  if (at === undefined) return `<div class="note">No reward waiting. The next comes with milestone ${X.m + 1}.</div><button class="act" data-act="page" data-page="mile">🏅 Milestones</button>`;
  const fromWeek = at >= 1000, m = fromWeek ? X.m : at;
  let h = `<div class="pickhead"><small class="cap">${fromWeek ? 'WEEK CRATE' : 'MILESTONE REACHED'}</small>${fromWeek ? '<div class="medal">🎁</div>' : `<div class="medal">${m}</div><h2>${mileName(m)}</h2>`}`
    + `<small>${fromWeek ? 'Seven days of tasks: choose one reward.' : `Railway level ${levelOfMile(m)} · grant of ${fmtMoney(grantOf(m))} paid`}</small></div><h3 class="c">Pick one reward</h3><div class="picks">`;
  for (const k of offerOf(g, at)) {
    const P = PERKS[k], has = X.perk[k] ?? 0;
    h += `<button class="pick" data-act="pick" data-k="${k}"><small class="tag">${P.tag}</small><b class="pic">${P.icon}</b><b>${P.name}</b><small>${k === 'cash' ? `${fmtMoney(cashPick(m))} now` : P.text}${has ? ` (you have ${has})` : ''}</small></button>`;
  }
  return h + `</div>${X.picks.length > 1 ? `<small class="why">${X.picks.length - 1} more to pick after this one</small>` : ''}`;
}

/** The 🏅 chip in the top bar: milestone, name and a thin bar. */
export function xpChip(g: Game): { m: number; name: string; f: number; badge: number } {
  const B = barOf(g); return { m: B.m, name: B.name, f: B.f, badge: claimable(g) };
}
