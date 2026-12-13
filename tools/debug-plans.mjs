import { buildCampaign } from '../game/src/tables.js';
import { createBattle, planCinder } from '../game/src/battle.js';
import { stage } from '../game/src/shots.js';

const mission = buildCampaign().missions.find((m) => m.id === 'sunken_quay-04');
const battle = createBattle(mission);
stage(battle);
planCinder(battle);
for (const u of battle.units.filter((x) => x.alive)) console.log(`${u.id} at ${u.x},${u.y}`);
for (const [id, plan] of battle.plans) console.log(id, '->', JSON.stringify(plan));
