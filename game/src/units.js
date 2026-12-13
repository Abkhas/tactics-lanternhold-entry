// The unit classes and their stats: one table per side. A unit is a class's stats plus its
// position, health and the two cooldown counters the rules use. Stats never change at run time, so
// a battle clones nothing but a few numbers.

/** Player squad classes. ap = action points a turn, move = tiles, range = attack reach in tiles. */
export const SQUAD_CLASSES = {
  vanguard: { name: 'Vanguard', ap: 6, move: 3, range: 1, power: 5, hp: 24, glyph: 'blade', blurb: 'Front line. Breaks cover.' },
  lancer: { name: 'Lancer', ap: 5, move: 2, range: 3, power: 7, hp: 16, glyph: 'lance', blurb: 'Long reach. Punishes open ground.' },
  weaver: { name: 'Weaver', ap: 5, move: 2, range: 2, power: 3, hp: 14, glyph: 'weave', blurb: 'Mends allies. Suppresses foes.' },
};

/** Enemy classes. Cinder uses the same rules with its own stat table. */
export const CINDER_CLASSES = {
  raider: { name: 'Raider', ap: 5, move: 3, range: 1, power: 4, hp: 12 },
  archer: { name: 'Archer', ap: 5, move: 2, range: 3, power: 5, hp: 10 },
  brute: { name: 'Brute', ap: 5, move: 2, range: 1, power: 7, hp: 20 },
  wisp: { name: 'Wisp', ap: 5, move: 3, range: 2, power: 4, hp: 8 },
};

/** Abilities: ap cost, cooldown in rounds, and the exact effect the battle applies. */
export const ABILITIES = {
  push: { name: 'Press', ap: 2, cooldown: 1, blurb: 'Strike and shove the foe one tile back.' },
  mend: { name: 'Mend', ap: 3, cooldown: 2, blurb: 'Restore 6 HP to an ally in range.' },
  mark: { name: 'Mark', ap: 2, cooldown: 1, blurb: 'The marked foe takes +3 from every hit.' },
  pierce: { name: 'Pierce', ap: 2, cooldown: 1, blurb: 'Ignore cover. 4 damage.' },
  volley: { name: 'Volley', ap: 2, cooldown: 2, blurb: '5 damage to a foe and 2 to foes beside it.' },
};

/** Which abilities a class owns, in panel order. */
export const CLASS_ABILITIES = {
  vanguard: ['push'],
  lancer: ['pierce'],
  weaver: ['mend', 'mark'],
  raider: [],
  archer: ['volley'],
  brute: [],
  wisp: ['mark'],
};

/** The abilities a unit owns, in the order the panel lists them (so the hotkeys match). */
export function abilityList(unit) {
  return (CLASS_ABILITIES[unit.cls] ?? []).filter((key) => ABILITIES[key]);
}

/** The stats of a class on either side. */
export function classStats(side, cls) {
  return side === 'squad' ? SQUAD_CLASSES[cls] : CINDER_CLASSES[cls];
}

/** A display name for a unit: its class name. */
export function unitName(side, cls) {
  const stats = classStats(side, cls);
  return stats ? stats.name : cls;
}
