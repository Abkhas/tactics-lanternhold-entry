import { buildCampaign } from '../game/src/tables.js';
import { activeUnit, checkGoal, createBattle, endTurn, planCinder, runCinderTurn } from '../game/src/battle.js';
import { playSquadTurn } from '../game/src/simulation.js';

const mission = buildCampaign().missions.find((m) => m.id === (process.argv[2] ?? 'emberfall-05'));
const b = createBattle(mission);
planCinder(b);
for (let i = 0; i < 20; i += 1) {
  const u = activeUnit(b);
  console.log(i, 'goal', b.goal, 'round', b.round, 'queue', b.queue.join(','), 'active', u && u.id, 'alive', b.units.filter((x) => x.alive).map((x) => `${x.id}@${x.x},${x.y}:${x.hp}`).join(' '));
  if (!u) break;
  if (u.side === 'squad') playSquadTurn(b, u);
  else runCinderTurn(b, u);
  endTurn(b);
  checkGoal(b);
}
