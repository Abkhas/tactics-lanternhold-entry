// The battle: map generation, unit state, turn order, movement, attacks with their exact
// arithmetic, enemy plans, and the goal check. No drawing and no browser in it, so the same
// rules run in the page and in the headless solver.
//
// Every point of damage is one ledger line (see damageFor and attack):
//   hit = power + height (+1) + flank (+2 if the foe is outnumbered beside it)
//         - cover (-2, or -3 for the enemy's home cover) + mark (+3)
//   and the target's hp loses exactly that, never below 0.

import { ROUND_LIMIT, SIDE_CINDER, SIDE_SQUAD } from './config.js';
import { boardFor } from './maps.js';
import { ABILITIES, CLASS_ABILITIES, classStats } from './units.js';

export const TERRAIN = { open: 'open', cover: 'cover', high: 'high', hazard: 'hazard', relay: 'relay' };

export const GOAL_NONE = 0;
export const GOAL_ROUT = 1;
export const GOAL_RELAY = 2;
export const GOAL_LOST = 3;

export const PHASE_PLAN = 'plan';
export const PHASE_END = 'end';

/** Squads a region fields, from the tables' region list. */
const SQUAD_OF = [
  ['vanguard', 'lancer'],
  ['vanguard', 'lancer', 'weaver'],
  ['vanguard', 'lancer', 'weaver'],
  ['vanguard', 'lancer', 'weaver'],
  ['vanguard', 'lancer', 'weaver'],
  ['vanguard', 'lancer', 'weaver'],
];

/** Create a battle for a mission: map, units, turn queue, and the plans Cinder starts with. */
export function createBattle(mission) {
  const map = boardFor(mission);
  const units = [];
  const squadClasses = SQUAD_OF[mission.region] ?? SQUAD_OF[0];
  squadClasses.forEach((cls, index) => {
    const stats = classStats(SIDE_SQUAD, cls);
    const spot = map.squadSpawn[index] ?? map.squadSpawn[0];
    units.push(makeUnit(SIDE_SQUAD, cls, index, spot.x, spot.y, stats));
  });
  mission.roster.forEach((cls, index) => {
    const stats = classStats(SIDE_CINDER, cls);
    const spot = map.cinderSpawn[index % map.cinderSpawn.length];
    // Two units on one spawn tile: nudge along the column.
    let x = spot.x;
    let y = spot.y;
    while (unitAtIn(units, x, y)) {
      if (y > 0) y -= 1;
      else x = Math.max(0, x - 1);
    }
    units.push(makeUnit(SIDE_CINDER, cls, index, x, y, stats));
  });

  const initiative = (unit) => {
    const stats = classStats(unit.side, unit.cls);
    return stats.move + stats.range;
  };
  const order = [...units]
    .sort((a, b) => (a.side === b.side ? initiative(b) - initiative(a) || a.id.localeCompare(b.id) : a.side === SIDE_SQUAD ? -1 : 1))
    .map((unit) => unit.id);

  const battle = {
    mission, map, units, order,
    round: 1,
    queue: [...order],
    plans: new Map(),
    relayHeld: 0,
    goal: GOAL_NONE,
    phase: PHASE_PLAN,
    log: [],
    ledger: [],
  };
  planCinder(battle);
  battle.log.push({ kind: 'round', text: `Round 1. ${order.length} units in the order.` });
  return battle;
}

function makeUnit(side, cls, index, x, y, stats) {
  return {
    id: `${side}:${cls}:${index}`,
    side, cls, x, y,
    hp: stats.hp, maxHp: stats.hp,
    ap: stats.ap, maxAp: stats.ap,
    cooldowns: {}, mark: 0, alive: true,
  };
}

function unitAtIn(units, x, y) {
  return units.find((unit) => unit.alive && unit.x === x && unit.y === y) ?? null;
}

export function unitById(battle, id) {
  return battle.units.find((unit) => unit.id === id) ?? null;
}

export function livingUnits(battle) {
  return battle.order.map((id) => unitById(battle, id)).filter((unit) => unit && unit.alive);
}

/** The unit whose turn it is, or null when the battle is over. */
export function activeUnit(battle) {
  if (battle.goal !== GOAL_NONE) return null;
  for (let pass = 0; pass < 2; pass += 1) {
    while (battle.queue.length > 0) {
      const unit = unitById(battle, battle.queue[0]);
      if (unit && unit.alive) return unit;
      battle.queue.shift();
    }
    // The queue can empty here when its front units died before acting: start the next round.
    if (pass === 0 && battle.round < ROUND_LIMIT) newRound(battle);
    else break;
  }
  return null;
}

export function tileAt(battle, x, y) {
  if (x < 0 || y < 0 || y >= battle.map.h || x >= battle.map.w) return null;
  return battle.map.tiles[y * battle.map.w + x];
}

export function terrainAt(battle, x, y) {
  const tile = tileAt(battle, x, y);
  return tile ? tile.terrain : null;
}

export function unitAt(battle, x, y, except) {
  return battle.units.find((unit) => unit.alive && unit !== except && unit.x === x && unit.y === y) ?? null;
}

export function walkable(battle, x, y, except) {
  const tile = tileAt(battle, x, y);
  if (!tile || tile.blocked) return false;
  return !unitAt(battle, x, y, except);
}

/** Manhattan distance: the grid counts tiles, never diagonals. */
export function distance(a, b) {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

/** Tiles a unit can reach this turn, by breadth-first search of `move` steps. */
export function reachable(battle, unit) {
  const stats = classStats(unit.side, unit.cls);
  const seen = new Map();
  const queue = [{ x: unit.x, y: unit.y, d: 0 }];
  seen.set(`${unit.x},${unit.y}`, 0);
  while (queue.length > 0) {
    const here = queue.shift();
    if (here.d >= stats.move) continue;
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      const x = here.x + dx;
      const y = here.y + dy;
      const key = `${x},${y}`;
      if (seen.has(key)) continue;
      if (!walkable(battle, x, y, unit)) continue;
      seen.set(key, here.d + 1);
      queue.push({ x, y, d: here.d + 1 });
    }
  }
  seen.delete(`${unit.x},${unit.y}`);
  return seen;
}

/** Move a unit along the shortest route; spends the tiles from its action points. */
export function moveUnit(battle, unit, x, y) {
  const cost = reachable(battle, unit).get(`${x},${y}`);
  if (cost === undefined || cost > unit.ap) return false;
  unit.ap -= cost;
  unit.x = x;
  unit.y = y;
  battle.log.push({ kind: 'move', text: `${unitName(unit)} moves ${cost} tiles (${unit.ap} AP left).`, unit: unit.id });
  return true;
}

/** The unit's display name, with a numeral when two share a class. */
export function unitName(unit) {
  const base = classStats(unit.side, unit.cls)?.name ?? unit.cls;
  const index = Number(unit.id.split(':')[2]);
  return index > 0 ? `${base} ${index + 1}` : base;
}

/**
 * The exact damage of one hit, term by term, so the preview, the ledger and the rules can never
 * disagree: hit = power + height + flank - cover + mark.
 */
export function damageFor(battle, attacker, target, options = {}) {
  const stats = classStats(attacker.side, attacker.cls);
  const tile = tileAt(battle, target.x, target.y);
  const attackerTile = terrainAt(battle, attacker.x, attacker.y);
  const terms = [];
  let hit = stats.power;
  terms.push({ name: 'power', value: stats.power });
  if (attackerTile === TERRAIN.high) {
    hit += 1;
    terms.push({ name: 'height', value: 1 });
  }
  let beside = 0;
  for (const unit of battle.units) {
    if (unit.alive && unit.side === attacker.side && distance(unit, target) === 1) beside += 1;
  }
  if (beside >= 2) {
    hit += 2;
    terms.push({ name: 'flank', value: 2 });
  }
  if (tile && tile.terrain === TERRAIN.cover && !options.ignoreCover) {
    const cover = tile.home ? 3 : 2;
    hit -= cover;
    terms.push({ name: 'cover', value: -cover });
  }
  if (target.mark > 0) {
    hit += target.mark;
    terms.push({ name: 'mark', value: target.mark });
  }
  if (options.bonus) {
    hit += options.bonus;
    terms.push({ name: 'bonus', value: options.bonus });
  }
  return { hit: Math.max(0, hit), terms };
}

/** Whether the target is in attack range of the attacker. */
export function inRange(battle, attacker, target) {
  return distance(attacker, target) <= classStats(attacker.side, attacker.cls).range;
}

/** One basic attack (2 AP). Returns the ledger line, or null when it is not allowed. */
export function attack(battle, attacker, target) {
  if (!target.alive || !inRange(battle, attacker, target) || attacker.ap < 2) return null;
  const { hit, terms } = damageFor(battle, attacker, target);
  attacker.ap -= 2;
  const before = target.hp;
  target.hp = Math.max(0, target.hp - hit);
  const line = {
    kind: 'hit', attacker: attacker.id, target: target.id, hit, terms, before, after: target.hp,
    text: `${unitName(attacker)} hits ${unitName(target)} for ${hit} (${termText(terms)}); ${target.hp} HP left.`,
  };
  battle.log.push(line);
  battle.ledger.push(line);
  if (target.hp === 0) down(battle, target);
  return line;
}

/** The damage terms as one readable phrase: "power +5 flank +2 height +1". */
export function termText(terms) {
  return terms.map((term) => `${term.name} ${term.value > 0 ? '+' : ''}${term.value}`).join(' ');
}

function down(battle, unit) {
  unit.alive = false;
  const line = { kind: 'down', text: `${unitName(unit)} is down.`, unit: unit.id };
  battle.log.push(line);
  // The ledger keeps every hit and every unit that fell, so its total is the whole story.
  battle.ledger.push(line);
}

/** An ability of the unit's class, by key. Returns its log line, or null when not allowed. */
export function useAbility(battle, unit, ability, target) {
  const spec = ABILITIES[ability];
  if (!spec || !CLASS_ABILITIES[unit.cls]?.includes(ability)) return null;
  if (!canUseAbility(battle, unit, ability, target)) return null;
  unit.ap -= spec.ap;
  // +1 because the cooldown ticks once at the end of this same turn.
  unit.cooldowns[ability] = spec.cooldown + 1;
  const line = { kind: 'ability', text: '', ability };
  if (ability === 'push') {
    const { hit, terms } = damageFor(battle, unit, target);
    const before = target.hp;
    target.hp = Math.max(0, target.hp - hit);
    Object.assign(line, { target: target.id, before, after: target.hp });
    const dx = Math.sign(target.x - unit.x);
    const dy = Math.sign(target.y - unit.y);
    const shoved = target.alive && walkable(battle, target.x + dx, target.y + dy, target);
    if (shoved) {
      target.x += dx;
      target.y += dy;
    }
    line.hit = hit;
    line.text = `${unitName(unit)} presses ${unitName(target)} for ${hit} (${termText(terms)})${shoved ? ' and shoves it back' : ''}; ${target.hp} HP left.`;
    if (target.hp === 0) down(battle, target);
  } else if (ability === 'pierce') {
    const { hit, terms } = damageFor(battle, unit, target, { ignoreCover: true, bonus: 4 });
    const before = target.hp;
    target.hp = Math.max(0, target.hp - hit);
    line.hit = hit;
    Object.assign(line, { target: target.id, before, after: target.hp });
    line.text = `${unitName(unit)} pierces ${unitName(target)} for ${hit} (${termText(terms)} cover ignored); ${target.hp} HP left.`;
    if (target.hp === 0) down(battle, target);
  } else if (ability === 'mend') {
    const healed = Math.min(6, target.maxHp - target.hp);
    target.hp += healed;
    line.text = `${unitName(unit)} mends ${unitName(target)} for ${healed} HP (${target.hp}/${target.maxHp}).`;
  } else if (ability === 'mark') {
    target.mark = 3;
    line.text = `${unitName(unit)} marks ${unitName(target)} (+3 to every hit on it).`;
  } else if (ability === 'volley') {
    const { hit, terms } = damageFor(battle, unit, target);
    const before = target.hp;
    target.hp = Math.max(0, target.hp - hit);
    line.hit = hit;
    Object.assign(line, { target: target.id, before, after: target.hp });
    line.text = `${unitName(unit)} volleys ${unitName(target)} for ${hit} (${termText(terms)}); ${target.hp} HP left.`;
    if (target.hp === 0) down(battle, target);
    for (const other of battle.units) {
      if (other.alive && other !== target && other.side !== unit.side && distance(other, target) === 1) {
        other.hp = Math.max(0, other.hp - 2);
        line.text += ` Splash 2 to ${unitName(other)} (${other.hp} HP left).`;
        if (other.hp === 0) down(battle, other);
      }
    }
  }
  battle.log.push(line);
  battle.ledger.push(line);
  return line;
}

/** Whether a unit may use an ability on a target right now (range, ap, cooldown). */
export function canUseAbility(battle, unit, ability, target) {
  const spec = ABILITIES[ability];
  if (!spec || !CLASS_ABILITIES[unit.cls]?.includes(ability)) return false;
  if ((unit.cooldowns[ability] ?? 0) > 0 || unit.ap < spec.ap) return false;
  if (!target) return false;
  const stats = classStats(unit.side, unit.cls);
  if (ability === 'mend') return target.side === unit.side && distance(unit, target) <= stats.range;
  return target.side !== unit.side && distance(unit, target) <= stats.range;
}

/** End the acting unit's turn: hazard damage, cooldowns, the queue, then a new round. */
export function endTurn(battle) {
  const unit = activeUnit(battle);
  if (!unit) return;
  if (terrainAt(battle, unit.x, unit.y) === TERRAIN.hazard) {
    const before = unit.hp;
    unit.hp = Math.max(0, unit.hp - 2);
    battle.log.push({ kind: 'hazard', before, after: unit.hp, text: `${unitName(unit)} is scorched for 2 (${before} to ${unit.hp} HP).` });
    if (unit.hp === 0) down(battle, unit);
  }
  for (const key of Object.keys(unit.cooldowns)) unit.cooldowns[key] = Math.max(0, unit.cooldowns[key] - 1);
  unit.ap = 0;
  battle.queue.shift();
  while (battle.queue.length > 0 && !unitById(battle, battle.queue[0])?.alive) battle.queue.shift();
  if (battle.queue.length === 0) newRound(battle);
  checkGoal(battle);
  if (battle.goal !== GOAL_NONE) battle.phase = PHASE_END;
}

/** Start a new round: score the relay, reset points and marks, replan Cinder. */
function newRound(battle) {
  battle.round += 1;
  if (battle.round > ROUND_LIMIT) {
    battle.goal = GOAL_LOST;
    return;
  }
  const relayTile = battle.map.tiles.find((tile) => tile.terrain === TERRAIN.relay);
  if (relayTile && battle.units.some((unit) => unit.side === SIDE_SQUAD && unit.alive && unit.x === relayTile.x && unit.y === relayTile.y)) {
    battle.relayHeld += 1;
    battle.log.push({ kind: 'relay', text: `Relay held ${battle.relayHeld} of ${battle.mission.relayTurns}.` });
  }
  for (const unit of battle.units) {
    if (!unit.alive) continue;
    unit.ap = unit.maxAp;
    if (unit.mark > 0) unit.mark -= 1;
  }
  battle.queue = battle.order.filter((id) => unitById(battle, id)?.alive);
  planCinder(battle);
  battle.log.push({ kind: 'round', text: `Round ${battle.round}.` });
}

/**
 * Cinder's plan for the round, decided from the board alone (the solver uses the same rule):
 * each foe names the nearest squad unit and the tile it will step to, or holds and hits.
 */
export function planCinder(battle) {
  battle.plans = new Map();
  const foes = battle.units.filter((unit) => unit.side === SIDE_CINDER && unit.alive);
  const targets = battle.units.filter((unit) => unit.side === SIDE_SQUAD && unit.alive);
  for (const foe of foes) {
    let best = null;
    for (const target of targets) {
      const d = distance(foe, target);
      if (!best || d < best.d) best = { target, d };
    }
    if (!best) continue;
    const stats = classStats(SIDE_CINDER, foe.cls);
    let step = { x: foe.x, y: foe.y };
    if (best.d > stats.range) {
      const dx = Math.sign(best.target.x - foe.x);
      const dy = Math.sign(best.target.y - foe.y);
      for (const [sx, sy] of [[dx, 0], [0, dy], [dx, dy]]) {
        if (sx === 0 && sy === 0) continue;
        if (walkable(battle, foe.x + sx, foe.y + sy, foe)) {
          step = { x: foe.x + sx, y: foe.y + sy };
          break;
        }
      }
    }
    battle.plans.set(foe.id, { target: best.target.id, x: step.x, y: step.y, attacking: best.d <= stats.range });
  }
}

/** Run one Cinder unit's plan: step onto a better tile, then hit the target if in reach. */
export function runCinderTurn(battle, foe) {
  const plan = battle.plans.get(foe.id);
  if (!plan) return;
  const target = unitById(battle, plan.target);
  if (!target || !target.alive) return;
  const stats = classStats(SIDE_CINDER, foe.cls);
  if (distance(foe, target) > stats.range) {
    // Step to the reachable tile nearest the target, not onto a hazard, within the move points.
    const reach = reachable(battle, foe);
    let best = null;
    for (const [key, cost] of reach) {
      if (cost > Math.min(stats.move, foe.ap)) continue;
      const [x, y] = key.split(',').map(Number);
      const hazard = terrainAt(battle, x, y) === TERRAIN.hazard ? 4 : 0;
      const score = distance({ x, y }, target) * 10 + hazard + cost;
      if (!best || score < best.score) best = { x, y, score };
    }
    if (best) {
      foe.ap -= reach.get(`${best.x},${best.y}`) ?? 0;
      foe.x = best.x;
      foe.y = best.y;
    }
  }
  if (distance(foe, target) <= stats.range && foe.ap >= 2) {
    foe.ap -= 2;
    const { hit, terms } = damageFor(battle, foe, target);
    const before = target.hp;
    target.hp = Math.max(0, target.hp - hit);
    const line = {
      kind: 'hit', attacker: foe.id, target: target.id, hit, terms, before, after: target.hp,
      text: `${unitName(foe)} hits ${unitName(target)} for ${hit} (${termText(terms)}); ${target.hp} HP left.`,
    };
    battle.log.push(line);
    battle.ledger.push(line);
    if (target.hp === 0) down(battle, target);
  }
}

/** Win, lose, or still on. */
export function checkGoal(battle) {
  const squadAlive = battle.units.some((unit) => unit.side === SIDE_SQUAD && unit.alive);
  const cinderAlive = battle.units.some((unit) => unit.side === SIDE_CINDER && unit.alive);
  if (!squadAlive) {
    battle.goal = GOAL_LOST;
    return battle.goal;
  }
  if (battle.mission.objective === 'relay' && battle.relayHeld >= battle.mission.relayTurns) {
    battle.goal = GOAL_RELAY;
    return battle.goal;
  }
  if (!cinderAlive) {
    battle.goal = GOAL_ROUT;
    return battle.goal;
  }
  return battle.goal;
}

/** A one-line summary of the goal for the HUD. */
export function goalText(battle) {
  if (battle.goal === GOAL_ROUT) return battle.mission.objective === 'relay' ? 'Relay secured' : 'Cinder broken';
  if (battle.goal === GOAL_RELAY) return 'Relay held';
  if (battle.goal === GOAL_LOST) return battle.round > ROUND_LIMIT ? 'Withdrawn at the round limit' : 'Squad down';
  const alive = battle.units.filter((unit) => unit.side === SIDE_CINDER && unit.alive).length;
  if (battle.mission.objective === 'relay') return `Hold relay ${battle.relayHeld}/${battle.mission.relayTurns} · ${alive} Cinder left`;
  return `${alive} Cinder left`;
}
