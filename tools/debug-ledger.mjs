import { buildCampaign } from '../game/src/tables.js';
import { createBattle, endTurn, planCinder, runCinderTurn, attack } from '../game/src/battle.js';

const campaign = buildCampaign();
let shown = 0;
for (const mission of campaign.missions) {
  const battle = createBattle(mission);
  planCinder(battle);
  const startHp = new Map(battle.units.map((unit) => [unit.id, unit.hp]));
  let guard = 0;
  while (battle.goal === 0 && guard < 600) {
    guard += 1;
    const active = battle.units.find((u) => u.id === battle.queue[0] && u.alive);
    if (!active) break;
    if (active.side === 'cinder') runCinderTurn(battle, active);
    else {
      const foe = battle.units.filter((u) => u.alive && u.side === 'cinder').sort((a, b) => a.hp - b.hp)[0];
      if (foe) attack(battle, active, foe);
    }
    endTurn(battle);
  }
  const lost = battle.units.reduce((sum, unit) => sum + (startHp.get(unit.id) - unit.hp), 0);
  const ledgered = battle.ledger.filter((l) => l.kind === 'hit').reduce((sum, l) => sum + ((l.before ?? 0) - (l.after ?? 0)), 0);
  const hazard = battle.log.filter((l) => l.kind === 'hazard').reduce((sum, l) => sum + ((l.before ?? 0) - (l.after ?? 0)), 0);
  if (ledgered + hazard !== lost && shown < 3) {
    shown += 1;
    console.log(mission.id, 'lost', lost, 'ledger', ledgered, 'hazard', hazard);
    for (const unit of battle.units) console.log('  unit', unit.id, 'start', startHp.get(unit.id), 'now', unit.hp, 'alive', unit.alive);
    for (const l of battle.ledger) console.log('  ', l.kind, l.hit ?? '', 'before', l.before ?? '-', 'after', l.after ?? '-', l.text);
    for (const l of battle.log.filter((l) => l.kind === 'hazard')) console.log('  hazard', l.before, l.after, l.text);
  }
}
