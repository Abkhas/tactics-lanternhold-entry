// Board generation: one battlefield per mission, drawn from its region's terrain weights and
// the mission's seed. Nothing is hand-placed: the same mission id always grows the same board,
// so the brief, the screenshot and the solver all see one map.
//
// Tile kinds: open (nothing), cover (-2 damage to a unit standing on it, -3 at the enemy's home
// cover), high (ground: +1 damage), hazard (scorched: 2 damage to a unit that ends its turn on
// it), relay (the tile a hold mission must stand on).

import { createRandom } from './random.js';
import { REGIONS } from './tables.js';

/** Build the board for a mission. */
export function boardFor(mission) {
  const region = REGIONS[mission.region];
  const { w, h } = mission.board;
  const random = createRandom(mission.seed);
  const tiles = [];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      tiles.push({ x, y, terrain: rollTerrain(random, region.weights), home: false });
    }
  }
  const at = (x, y) => tiles[y * w + x];

  // Squad spawns: the left column, three rows from the top.
  const squadSpawn = [0, 1, 2].map((row) => ({ x: 0, y: Math.min(h - 1, row + Math.max(0, Math.floor((h - 3) / 2))) }));
  for (const spot of squadSpawn) at(spot.x, spot.y).terrain = 'open';

  // Cinder spawns: the right column, spread down it.
  const cinderSpawn = [];
  const count = Math.max(2, mission.roster.length);
  for (let index = 0; index < count; index += 1) {
    const y = h - 1 - (index % h);
    const x = w - 1 - Math.floor(index / h);
    cinderSpawn.push({ x: Math.max(1, x), y });
    at(Math.max(1, x), y).terrain = 'open';
  }

  // The relay sits in the middle of a hold mission, and its neighbours are cover: a place worth
  // holding is a place you can hold.
  if (mission.objective === 'relay') {
    const rx = Math.floor(w / 2);
    const ry = Math.floor(h / 2);
    at(rx, ry).terrain = 'relay';
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      const tile = at(Math.min(w - 1, Math.max(0, rx + dx)), Math.min(h - 1, Math.max(0, ry + dy)));
      if (tile.terrain === 'open') tile.terrain = 'cover';
    }
  }

  // The enemy's home cover: cover tiles in the right third of the board hit harder.
  for (const tile of tiles) if (tile.terrain === 'cover' && tile.x >= w - 3) tile.home = true;

  return { w, h, tiles, squadSpawn, cinderSpawn, at };
}

function rollTerrain(random, weights) {
  const roll = random();
  let sum = 0;
  for (const kind of ['open', 'cover', 'high', 'hazard']) {
    sum += weights[kind] ?? 0;
    if (roll < sum) return kind;
  }
  return 'open';
}

/** The tile's label for tooltips and the brief. */
export function terrainName(terrain) {
  if (terrain === 'cover') return 'Cover';
  if (terrain === 'high') return 'High ground';
  if (terrain === 'hazard') return 'Scorched';
  if (terrain === 'relay') return 'Relay';
  return 'Open';
}
