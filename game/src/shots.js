// Screenshot staging: ?shot=<name> puts the app in a fixed state for a capture, with no timers
// and no Cinder acting on its own. All four scenes come from one save fixture (see campaign.js)
// and one mission, so the set reads as four views of the same run, not four separate setups.

import { SIDE_CINDER, SIDE_SQUAD } from './config.js';
import { GOAL_ROUT, createBattle, planCinder, unitName } from './battle.js';
import { SCREEN_BATTLE, SCREEN_CAMPAIGN, SCREEN_DEBRIEF, SCREEN_TITLE } from './render.js';

export function installShots(app) {
  const query = new URLSearchParams(location.search);
  const shot = query.get('shot');
  if (!shot) return;
  app.campaign.useFixture(Number(query.get('seed') ?? '7'));

  if (shot === 'title') {
    app.screen = SCREEN_TITLE;
    return;
  }
  if (shot === 'campaign') {
    app.screen = SCREEN_CAMPAIGN;
    app.regionCursor = 2;
    return;
  }

  // The battle shots: the next open mission in the selected region, staged to a crisis moment.
  const region = Number(query.get('region') ?? '2');
  const missions = app.campaign.missions.filter((mission) => mission.region === region);
  const mission = (query.get('mission') && app.campaign.missionById(query.get('mission')))
    || missions.find((m) => app.campaign.isOpen(m))
    || missions[0];
  const battle = createBattle(mission);
  app.battle = battle;
  app.screen = SCREEN_BATTLE;
  stage(battle);
  planCinder(battle);
  if (shot === 'debrief') {
    // A short played-out run first, so the ledger holds the hits it took to get here, then the win.
    const foes = battle.units.filter((unit) => unit.side === SIDE_CINDER).slice(0, 2);
    for (const foe of foes) {
      foe.hp = 0;
      foe.alive = false;
      battle.ledger.push({ kind: 'down', text: `${unitName(foe)} is down.`, unit: foe.id });
    }
    const hero = battle.units.find((unit) => unit.side === SIDE_SQUAD && unit.alive);
    if (hero) {
      battle.ledger.unshift({ kind: 'hit', hit: 6, text: 'Lancer hits Raider for 6 (power +7 cover -2 flank +2); 6 HP left.' });
      battle.ledger.unshift({ kind: 'hit', hit: 9, text: 'Vanguard hits Archer for 9 (power +5 height +1 flank +2 mark +3); 1 HP left.' });
      hero.hp = Math.max(4, hero.hp - 5);
    }
    battle.round = 6;
    battle.goal = GOAL_ROUT;
    // The same step the app takes before it shows the debrief: the win is recorded first.
    app.campaign.clear(battle);
    app.screen = SCREEN_DEBRIEF;
  }
}

/** Put the board in a mid-crisis position: wounds, a kill in reach, a threat beside it. */
export function stage(battle) {
  const squad = battle.units.filter((unit) => unit.side === SIDE_SQUAD);
  const foes = battle.units.filter((unit) => unit.side === SIDE_CINDER);
  const hero = squad[1] ?? squad[0];
  const threatA = foes[1] ?? foes[0];
  const threatB = foes[0] ?? foes[1];
  if (!hero || !threatA || !threatB) return;
  // The hero and the two foes stand in a knot near the middle: reachable, wounded, readable.
  const cx = Math.floor(battle.map.w / 2);
  const cy = Math.floor(battle.map.h / 2);
  hero.x = cx;
  hero.y = cy + 1;
  threatA.x = cx + 1;
  threatA.y = cy + 1;
  threatB.x = cx - 1;
  threatB.y = cy;
  hero.hp = Math.max(3, Math.round(hero.maxHp * 0.45));
  hero.ap = 2;
  threatA.hp = 3;
  threatB.hp = Math.round(threatB.maxHp * 0.8);
  // The rest of the squad stands one ring out, on free tiles.
  const others = squad.filter((unit) => unit !== hero);
  const spots = [
    { x: cx - 1, y: cy + 2 },
    { x: cx + 1, y: cy + 2 },
    { x: cx - 2, y: cy + 1 },
  ];
  others.forEach((unit, index) => {
    const spot = spots[index];
    if (!spot) return;
    const taken = [hero, threatA, threatB, ...others.slice(0, index)].some((u) => u.x === spot.x && u.y === spot.y);
    if (!taken) {
      unit.x = spot.x;
      unit.y = spot.y;
    }
  });
  // Make the hero's turn the active one by draining the queue to it.
  while (battle.queue[0] && battle.queue[0] !== hero.id) {
    const unit = battle.units.find((u) => u.id === battle.queue[0]);
    battle.queue.shift();
    if (unit) unit.ap = 0;
  }
  if (!battle.queue.includes(hero.id)) battle.queue.unshift(hero.id);
  battle.round = 4;
  battle.log = [
    { kind: 'round', text: 'Round 4.' },
    { kind: 'move', text: 'Lancer moves 2 tiles (3 AP left).' },
    { kind: 'hit', text: 'Raider hits Vanguard for 5 (power +5); 9 HP left.' },
    { kind: 'hit', text: 'Vanguard hits Raider for 8 (power +5 flank +2 height +1); 2 HP left.' },
  ];
  battle.ledger = [
    { kind: 'hit', hit: 5, text: 'Raider hits Vanguard for 5 (power +5); 9 HP left.' },
    { kind: 'hit', hit: 8, text: 'Vanguard hits Raider for 8 (power +5 flank +2 height +1); 2 HP left.' },
  ];
}
