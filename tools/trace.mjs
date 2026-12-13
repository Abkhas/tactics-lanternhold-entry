// Trace one mission with the solver's own choices, printing the battle log as it happens.
// Run: node tools/trace.mjs emberfall-05

import { buildCampaign } from '../game/src/tables.js';
import { activeUnit, checkGoal, createBattle, endTurn, GOAL_NONE, planCinder, runCinderTurn } from '../game/src/battle.js';
import { playSquadTurn, solveMission } from '../game/src/simulation.js';

const id = process.argv[2] ?? 'emberfall-05';
const mission = buildCampaign().missions.find((m) => m.id === id);
const battle = createBattle(mission);
planCinder(battle);
let printed = 0;
let guard = 0;
while (battle.goal === GOAL_NONE && guard < 200) {
  guard += 1;
  const unit = activeUnit(battle);
  if (!unit) break;
  if (unit.side === 'squad') playSquadTurn(battle, unit);
  else runCinderTurn(battle, unit);
  endTurn(battle);
  checkGoal(battle);
  for (const line of battle.log.slice(printed)) console.log(line.text);
  printed = battle.log.length;
}
console.log(`result: goal ${battle.goal} round ${battle.round}`);
console.log('solver:', solveMission(mission));
