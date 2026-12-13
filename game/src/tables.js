// The campaign's data tables. Every one of GRIDBREAK's 132 missions is derived from these
// tables by buildMission(): six regions, each with its own enemy pool, terrain weights, squad
// size and a budget curve, plus one named operation per region. Nothing is hand-placed per
// mission; a mission is a pure function of its region, its index and these numbers, so the
// campaign map, the mission brief and the battlefield always agree.

import { createRandom, hashString, pickInt } from './random.js';

/** 6 regions x 22 missions = 132 missions. */
export const MISSIONS_PER_REGION = 22;

/** Board size grows with the region. */
const BOARD_BY_REGION = [
  { w: 8, h: 6 },
  { w: 8, h: 6 },
  { w: 9, h: 6 },
  { w: 9, h: 7 },
  { w: 10, h: 7 },
  { w: 10, h: 7 },
];

export const REGIONS = [
  {
    id: 'emberfall',
    name: 'Emberfall Reach',
    terrain: 'ash flats',
    blurb: 'Cinder raiders hold the ash road. The squad takes it back a tile at a time.',
    enemies: ['raider', 'wisp'],
    weights: { open: 0.55, cover: 0.2, high: 0.1, hazard: 0.15 },
    squad: ['vanguard', 'lancer'],
    budget: [2, 5],
    objective: 'rout',
    op: 'The Ash Gate',
  },
  {
    id: 'glasswood',
    name: 'Glasswood',
    terrain: 'quartz pines',
    blurb: 'The pines cut sight lines to ribbons. Archers love it here. So does cover.',
    enemies: ['raider', 'archer'],
    weights: { open: 0.4, cover: 0.35, high: 0.15, hazard: 0.1 },
    squad: ['vanguard', 'lancer', 'weaver'],
    budget: [3, 7],
    objective: 'rout',
    op: 'The Singing Pines',
  },
  {
    id: 'sunken_quay',
    name: 'Sunken Quay',
    terrain: 'tide-worn docks',
    blurb: 'Half the quay is under water. What is left is narrow, wet and full of Cinder.',
    enemies: ['raider', 'archer', 'wisp'],
    weights: { open: 0.35, cover: 0.3, high: 0.1, hazard: 0.25 },
    squad: ['vanguard', 'lancer', 'weaver'],
    budget: [4, 9],
    objective: 'rout',
    op: 'The Broken Lighthouse',
  },
  {
    id: 'kilnworks',
    name: 'Kilnworks',
    terrain: 'furnace yards',
    blurb: 'The old kilns still breathe. Brutes hold the yards, and the floors burn.',
    enemies: ['raider', 'brute', 'archer'],
    weights: { open: 0.35, cover: 0.25, high: 0.15, hazard: 0.25 },
    squad: ['vanguard', 'lancer', 'weaver'],
    budget: [6, 11],
    objective: 'rout',
    op: 'The Great Kiln',
  },
  {
    id: 'sable_spire',
    name: 'Sable Spire',
    terrain: 'black terraces',
    blurb: 'Terraces stacked like a stair to nothing. Every height is a firing line.',
    enemies: ['archer', 'brute', 'wisp'],
    weights: { open: 0.3, cover: 0.25, high: 0.3, hazard: 0.15 },
    squad: ['vanguard', 'lancer', 'weaver'],
    budget: [8, 14],
    objective: 'relay',
    op: 'The Spire Relay',
  },
  {
    id: 'cinder_court',
    name: 'Cinder Court',
    terrain: 'the enemy seat',
    blurb: 'The last court of the Cinder. Everything they have left is between the squad and it.',
    enemies: ['brute', 'archer', 'wisp', 'raider'],
    weights: { open: 0.3, cover: 0.3, high: 0.2, hazard: 0.2 },
    squad: ['vanguard', 'lancer', 'weaver'],
    budget: [10, 16],
    objective: 'relay',
    op: 'The Cinder Throne',
  },
];

/**
 * The mission table: region index, mission number, id, objective, relay turns and the board
 * seed are all derived; the enemy roster is drawn from the region's pool within its budget.
 */
export function buildMission(regionIndex, missionIndex) {
  const region = REGIONS[regionIndex];
  const number = missionIndex + 1;
  const id = `${region.id}-${String(number).padStart(2, '0')}`;
  const seed = hashString(id);
  const random = createRandom(seed);

  // Every 11th mission is a named operation with a bigger force and a relay objective.
  const isOp = number % 11 === 0;
  const objective = isOp ? 'relay' : region.objective === 'relay' && missionIndex % 2 === 0 ? 'relay' : 'rout';
  const relayTurns = objective === 'relay' ? 2 + Math.floor((regionIndex + missionIndex % 6) / 3) : 0;

  // Budget: the region's curve, plus the operation's bump.
  const t = missionIndex / (MISSIONS_PER_REGION - 1);
  const budget = Math.round(region.budget[0] + (region.budget[1] - region.budget[0]) * t) + (isOp ? 2 : 0);

  // Enemy roster: draw from the pool until the budget is spent, always at least 2.
  const roster = [];
  let left = budget;
  let guard = 0;
  while ((left > 0 || roster.length < 2) && guard < 40) {
    guard += 1;
    const cls = region.enemies[Math.floor(random() * region.enemies.length)];
    const cost = ENEMY_COST[cls];
    if (cost > left && roster.length >= 2) break;
    roster.push(cls);
    left -= cost;
  }

  const board = BOARD_BY_REGION[regionIndex];
  const par = parFor(objective, relayTurns, roster, board.w * board.h);
  return {
    id,
    number,
    region: regionIndex,
    regionName: region.name,
    name: isOp ? region.op : `${region.name} ${String(number).padStart(2, '0')}`,
    op: isOp,
    objective,
    relayTurns,
    budget,
    roster,
    seed,
    board,
    par,
    headline:
      objective === 'relay'
        ? `Hold the relay ${relayTurns} turns against ${roster.length} Cinder.`
        : `Break ${roster.length} Cinder holding ${region.terrain}.`,
  };
}

/** What each enemy class adds to the budget. */
const ENEMY_COST = { raider: 1, wisp: 1, archer: 2, brute: 3 };

/** The whole campaign, built once at boot: 6 regions x 22 missions. */
export function buildCampaign() {
  const missions = [];
  for (let regionIndex = 0; regionIndex < REGIONS.length; regionIndex += 1) {
    for (let missionIndex = 0; missionIndex < MISSIONS_PER_REGION; missionIndex += 1) {
      missions.push(buildMission(regionIndex, missionIndex));
    }
  }
  return { regions: REGIONS, missions };
}

/**
 * Par turns for a mission, from the tables alone: the force you must break, at the rate a
 * competent squad breaks it, plus the rounds a relay must stand. It is a planning figure, not a
 * grade: the ledger shows it beside the solver's own result.
 */
export function parFor(objective, relayTurns, roster, tiles) {
  let hp = 0;
  for (const cls of roster) hp += BASE_HP[cls];
  const turns = Math.ceil(hp / 14) + Math.floor(tiles / 40);
  return objective === 'relay' ? Math.max(turns, relayTurns + 1) : turns;
}

const BASE_HP = { raider: 12, archer: 10, brute: 20, wisp: 8 };

/** The region a mission id names, or null. */
export function regionOf(mission) {
  return REGIONS[mission.region];
}
