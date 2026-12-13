// Compare par with the solver's turns per region, to tune the par formula from the tables.
// Run: node tools/calibrate.mjs

import { buildCampaign } from '../game/src/tables.js';
import { solveMission } from '../game/src/simulation.js';

const campaign = buildCampaign();
for (let region = 0; region < campaign.regions.length; region += 1) {
  const rows = campaign.missions.filter((m) => m.region === region).map((m) => ({ mission: m, result: solveMission(m) }));
  const par = rows.reduce((sum, r) => sum + r.mission.par, 0) / rows.length;
  const won = rows.filter((r) => r.result.won);
  const turns = won.reduce((sum, r) => sum + r.result.turns, 0) / Math.max(1, won.length);
  const foes = rows.reduce((sum, r) => sum + r.mission.roster.length, 0) / rows.length;
  console.log(`${campaign.regions[region].name}: par avg ${par.toFixed(1)}, solver avg ${turns.toFixed(1)}, win ${won.length}/${rows.length}, foes avg ${foes.toFixed(1)}`);
}
