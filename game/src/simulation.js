// The solver: a deterministic auto-player that plays a mission with the real battle rules and
// reports how it did. It is not a grade: the ledger shows its turns beside the mission's par, so
// you can see what the tables expect and what a plain greedy plan actually takes.

import {
  GOAL_NONE, GOAL_LOST, activeUnit, attack, checkGoal, createBattle, damageFor,
  distance, endTurn, inRange, moveUnit, planCinder, reachable, runCinderTurn,
  terrainAt, useAbility,
} from './battle.js';
import { classStats } from './units.js';
import { SIDE_CINDER, SIDE_SQUAD } from './config.js';

/** Play a mission to its end with a greedy plan. Returns {won, turns, squadLeft, kills}. */
export function solveMission(mission) {
  const battle = createBattle(mission);
  planCinder(battle);
  let guard = 0;
  while (battle.goal === GOAL_NONE && guard < 600) {
    guard += 1;
    const unit = activeUnit(battle);
    if (!unit) break;
    if (unit.side === SIDE_CINDER) {
      runCinderTurn(battle, unit);
      endTurn(battle);
      checkGoal(battle);
      continue;
    }
    playSquadTurn(battle, unit);
    if (battle.goal !== GOAL_NONE) break;
    endTurn(battle);
    checkGoal(battle);
  }
  return {
    won: battle.goal !== GOAL_NONE && battle.goal !== GOAL_LOST,
    turns: battle.round,
    squadLeft: battle.units.filter((u) => u.side === SIDE_SQUAD && u.alive).length,
    kills: battle.units.filter((u) => u.side === SIDE_CINDER && !u.alive).length,
    foes: battle.units.filter((u) => u.side === SIDE_CINDER).length,
  };
}

/** One squad unit's turn: mend if hurt, close in when nothing is in reach, then spend AP on hits. */
export function playSquadTurn(battle, unit) {
  const foes = () => battle.units.filter((u) => u.alive && u.side === SIDE_CINDER);
  const allies = () => battle.units.filter((u) => u.alive && u.side === SIDE_SQUAD);

  if (unit.cls === 'weaver') {
    const hurt = allies().filter((u) => u.hp < u.maxHp).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (hurt && (unit.cooldowns.mend ?? 0) === 0 && unit.ap >= 3) useAbility(battle, unit, 'mend', hurt);
  }

  if (!foes().some((foe) => inRange(battle, unit, foe))) {
    // Close in: the reachable tile nearest a foe, avoiding hazard tiles.
    const reach = reachable(battle, unit);
    let best = null;
    for (const [key, cost] of reach) {
      if (cost > unit.ap) continue;
      const [x, y] = key.split(',').map(Number);
      const hazard = terrainAt(battle, x, y) === 'hazard' ? 1 : 0;
      const nearest = Math.min(...foes().map((foe) => distance({ x, y }, foe)), 99);
      const score = nearest * 10 + hazard * 3 + cost;
      if (!best || score < best.score) best = { x, y, score };
    }
    if (best) moveUnit(battle, unit, best.x, best.y);
  }

  // Spend every point on the best hit left: kill first, then lowest HP, then biggest hit.
  for (let swings = 0; swings < 6 && unit.ap >= 2; swings += 1) {
    let best = null;
    for (const foe of foes()) {
      if (!inRange(battle, unit, foe)) continue;
      const { hit } = damageFor(battle, unit, foe);
      const left = Math.max(0, foe.hp - hit);
      const score = left * 100 - hit;
      if (!best || score < best.score) best = { foe, score };
    }
    if (!best) break;
    attack(battle, unit, best.foe);
  }
}

/** Run at most once per mission id, cached: the solver figure shown in the ledger. */
const cache = new Map();
export function solverFor(mission) {
  if (!cache.has(mission.id)) cache.set(mission.id, solveMission(mission));
  return cache.get(mission.id);
}
