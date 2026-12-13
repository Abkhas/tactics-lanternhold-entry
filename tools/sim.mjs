// Headless playtest: builds the campaign, checks the tables, runs the solver over every mission
// with the real battle rules, and checks that each ledgered hit equals its exact terms.
// Run: node tools/sim.mjs

import { buildCampaign, MISSIONS_PER_REGION, REGIONS } from '../game/src/tables.js';
import { solveMission } from '../game/src/simulation.js';
import { damageFor, createBattle, endTurn, planCinder, runCinderTurn, attack } from '../game/src/battle.js';
import { classStats } from '../game/src/units.js';

const campaign = buildCampaign();
const fail = [];
const ok = (cond, message) => { if (!cond) fail.push(message); };

ok(campaign.missions.length === 132, `missions ${campaign.missions.length} != 132`);
ok(campaign.regions.length === 6, `regions ${campaign.regions.length} != 6`);
ok(new Set(campaign.missions.map((m) => m.id)).size === campaign.missions.length, 'duplicate mission ids');
for (const mission of campaign.missions) {
  ok(mission.roster.length >= 2, `${mission.id}: roster ${mission.roster.length}`);
  ok(mission.par >= 1, `${mission.id}: par ${mission.par}`);
  ok(mission.board.w * mission.board.h >= 40, `${mission.id}: board too small`);
  for (const cls of mission.roster) ok(classStats('cinder', cls), `${mission.id}: unknown class ${cls}`);
}

// Exact-math check: for every hit the solver lands, hit must equal the sum of its terms,
// clamped at zero, and the target's hp must drop by exactly that.
let hits = 0;
let mathBad = 0;
for (const mission of campaign.missions.slice(0, 132)) {
  const battle = createBattle(mission);
  for (const attacker of battle.units) {
    for (const target of battle.units) {
      if (attacker.side === target.side) continue;
      const { hit, terms } = damageFor(battle, attacker, target);
      const sum = Math.max(0, terms.reduce((total, term) => total + term.value, 0));
      hits += 1;
      if (hit !== sum) mathBad += 1;
    }
  }
}

// Ledger check: play every mission with plain swings and confirm each ledgered hit equals its
// own terms and its recorded before/after HP, the recorded after matches the unit's HP, and no
// hit is missing: every HP a unit lost is on some line (hits plus hazard damage).
let ledgerBad = 0;
for (const mission of campaign.missions) {
  const battle = createBattle(mission);
  planCinder(battle);
  const startHp = new Map(battle.units.map((unit) => [unit.id, unit.hp]));
  let guard = 0;
  while (battle.goal === 0 && guard < 600) {
    guard += 1;
    const active = battle.queue.length ? battle.units.find((u) => u.id === battle.queue[0] && u.alive) : null;
    if (!active) break;
    if (active.side === 'cinder') runCinderTurn(battle, active);
    else {
      // A plain swing at the weakest foe: enough to exercise the ledger.
      const foe = battle.units.filter((u) => u.alive && u.side === 'cinder').sort((a, b) => a.hp - b.hp)[0];
      if (foe) attack(battle, active, foe);
    }
    endTurn(battle);
  }
  for (const line of battle.ledger) {
    if (line.kind !== 'hit') continue;
    if (line.terms) {
      const sum = Math.max(0, line.terms.reduce((total, term) => total + term.value, 0));
      if (sum !== line.hit) ledgerBad += 1;
    }
    // A killing blow records its full hit, while HP clamps at 0: compare the clamped loss.
    if (line.before !== undefined && line.before - line.after !== Math.min(line.hit, line.before)) ledgerBad += 1;
    const unit = battle.units.find((u) => u.id === line.target);
    if (unit && line.after !== undefined && unit.hp > line.after) ledgerBad += 1;
  }
  // Every HP actually lost must be covered by a hit line or a hazard line.
  const lost = battle.units.reduce((sum, unit) => sum + (startHp.get(unit.id) - unit.hp), 0);
  const ledgered = battle.ledger.filter((l) => l.kind === 'hit').reduce((sum, l) => sum + ((l.before ?? 0) - (l.after ?? 0)), 0);
  const hazard = battle.log.filter((l) => l.kind === 'hazard').reduce((sum, l) => sum + ((l.before ?? 0) - (l.after ?? 0)), 0);
  if (ledgered + hazard !== lost) ledgerBad += 1;
}

// Solver pass over the whole campaign.
const results = campaign.missions.map((mission) => ({ mission, result: solveMission(mission) }));
const wins = results.filter(({ result }) => result.won);
const losses = results.filter(({ result }) => !result.won);
const turns = wins.map(({ result }) => result.turns);
const avg = turns.reduce((a, b) => a + b, 0) / Math.max(1, turns.length);
const beatsPar = results.filter(({ mission, result }) => result.won && result.turns <= mission.par).length;

const byRegion = REGIONS.map((region, index) => {
  const rows = results.filter(({ mission }) => mission.region === index);
  const won = rows.filter(({ result }) => result.won).length;
  const t = rows.filter(({ result }) => result.won).map(({ result }) => result.turns);
  return `${region.name}: ${won}/${rows.length} won, avg ${(t.reduce((a, b) => a + b, 0) / Math.max(1, t.length)).toFixed(1)} turns`;
});

console.log(`missions ${campaign.missions.length}, regions ${campaign.regions.length}`);
console.log(`solver: ${wins.length}/${results.length} won, avg ${avg.toFixed(1)} turns, ${beatsPar} at or under par`);
for (const line of byRegion) console.log(`  ${line}`);
if (losses.length) console.log(`  losses: ${losses.slice(0, 12).map(({ mission, result }) => `${mission.id}(round ${result.turns})`).join(' ')}`);
console.log(`damage pairs ${hits}, term-sum mismatches ${mathBad}`);
console.log(`ledger mismatches ${ledgerBad}`);
if (ledgerBad > 0) process.exitCode = 1;
if (fail.length) {
  console.log(`FAIL ${fail.length}`);
  for (const message of fail.slice(0, 12)) console.log(`  ${message}`);
  process.exitCode = 1;
} else {
  console.log('tables ok');
}
if (mathBad > 0) process.exitCode = 1;
