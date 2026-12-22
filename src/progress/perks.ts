import type { Game } from '../state.ts';

/** Rewards to pick from: each pick stacks, up to a cap. */
export type PerkKey = 'track' | 'bridge' | 'speed' | 'cargo' | 'pay' | 'build' | 'xp' | 'cash';
export const PERKS: Record<PerkKey, { icon: string; name: string; tag: string; text: string; step: number; max: number }> = {
  track: { icon: '⛏', name: 'Navvy Gangs', tag: 'PERK', text: 'Track squares cost 10% less', step: 0.1, max: 0.4 },
  bridge: { icon: '🌉', name: 'Bridge Engineers', tag: 'PERK', text: 'Bridge squares cost 20% less', step: 0.2, max: 0.6 },
  speed: { icon: '🚂', name: 'Express Boilers', tag: 'ENGINE', text: 'All trains run 8% faster', step: 0.08, max: 0.4 },
  cargo: { icon: '🚃', name: 'Longer Wagons', tag: 'ENGINE', text: 'Every train carries 10% more', step: 0.1, max: 0.5 },
  pay: { icon: '🏪', name: 'Market Days', tag: 'TOWNS', text: 'Towns pay 5% more for deliveries', step: 0.05, max: 0.3 },
  build: { icon: '🏗', name: 'Builders’ Yard', tag: 'PERK', text: 'Buildings cost 10% less', step: 0.1, max: 0.4 },
  xp: { icon: '⭐', name: 'Company Charter', tag: 'COMPANY', text: 'Earn 10% more XP', step: 0.1, max: 0.5 },
  cash: { icon: '💰', name: 'Investors’ Purse', tag: 'CASH', text: 'A one-off grant', step: 0, max: 0 },
};

/** How much a perk gives now (0.2 = 20%). */
export const perkOf = (g: Game, k: PerkKey) => { const P = PERKS[k]; return Math.min(P.max, (g.s.xps?.perk?.[k] ?? 0) * P.step); };
/** Multipliers used by the rules. */
export const trackMul = (g: Game) => 1 - perkOf(g, 'track');
export const bridgeMul = (g: Game) => 1 - perkOf(g, 'bridge');
export const speedMul = (g: Game) => 1 + perkOf(g, 'speed');
export const cargoMul = (g: Game) => 1 + perkOf(g, 'cargo');
export const payPerk = (g: Game) => 1 + perkOf(g, 'pay');
export const buildMul = (g: Game) => 1 - perkOf(g, 'build');

