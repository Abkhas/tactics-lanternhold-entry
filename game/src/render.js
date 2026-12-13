// Drawing only: the app's state in, pixels out. The 1280x720 field is scaled to the window and
// centred, the margin filled with the backdrop. Flat colours, large numerals, and one silhouette
// per unit class: everything here is sized to stay readable when the frame is shrunk.

import { BOARD, CRISIS, FIELD, MONO, PALETTE, PANEL, TILE } from './config.js';
import { bar, box, text, unitGlyph, wrap } from './paint.js';
import { TERRAIN, GOAL_LOST, GOAL_NONE, damageFor, goalText } from './battle.js';
import { ABILITIES, abilityList, classStats } from './units.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_CAMPAIGN = 'campaign';
export const SCREEN_BATTLE = 'battle';
export const SCREEN_DEBRIEF = 'debrief';

const TERRAIN_FILL = {
  open: PALETTE.tile,
  cover: '#2c4056',
  high: '#2e4a3b',
  hazard: '#4a2630',
  relay: '#4a3a1c',
};

const TERRAIN_LEGEND = [
  ['cover', 'Cover -2'],
  ['high', 'High +1'],
  ['hazard', 'Scorch 2'],
  ['relay', 'Relay'],
];

/** Compute the board's pixel frame for a map of w x h tiles, centred in the board area. */
export function boardFrame(w, h) {
  const size = Math.min(BOARD.w / w, BOARD.h / h, TILE);
  const width = size * w;
  const height = size * h;
  return {
    size,
    x: BOARD.x + (BOARD.w - width) / 2,
    y: BOARD.y + (BOARD.h - height) / 2,
    w: width,
    h: height,
  };
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  /** Paint one frame of the app. */
  function draw(app) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    if (app.screen === SCREEN_TITLE) drawTitle(ctx, app);
    else if (app.screen === SCREEN_CAMPAIGN) drawCampaign(ctx, app);
    else if (app.screen === SCREEN_DEBRIEF) drawDebrief(ctx, app);
    else drawBattle(ctx, app);
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, resize };
}

// ---------------------------------------------------------------- shared frame

function drawTopBar(ctx, app, title, subtitle, big = null) {
  ctx.fillStyle = '#0e141d';
  ctx.fillRect(0, 0, FIELD.width, 112);
  ctx.fillStyle = PALETTE.boardEdge;
  ctx.fillRect(0, 110, FIELD.width, 2);
  text(ctx, title.toUpperCase(), 24, 40, 30, PALETTE.text, 'left', '800');
  text(ctx, subtitle, 24, 78, 20, PALETTE.muted, 'left', '500');
  if (big) {
    text(ctx, big.value, FIELD.width - 24, 54, 38, big.color ?? PALETTE.text, 'right', '800', MONO);
    text(ctx, big.label, FIELD.width - 24, 86, 16, PALETTE.muted, 'right', '600');
  }
}

function drawBottomBar(ctx, hint) {
  ctx.fillStyle = '#0e141d';
  ctx.fillRect(0, FIELD.height - 34, FIELD.width, 34);
  text(ctx, hint, FIELD.width / 2, FIELD.height - 11, 17, PALETTE.muted, 'center', '600');
}

// ---------------------------------------------------------------- title

function drawTitle(ctx, app) {
  ctx.fillStyle = '#0e141d';
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  // A dim board motif behind the title: a few tiles and two facing glyphs.
  const frame = boardFrame(9, 6);
  for (let y = 0; y < 6; y += 1) {
    for (let x = 0; x < 9; x += 1) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#111826' : '#0f1521';
      ctx.fillRect(frame.x + x * frame.size, frame.y + y * frame.size, frame.size - 2, frame.size - 2);
    }
  }
  ctx.fillStyle = 'rgba(11, 15, 22, 0.82)';
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);

  text(ctx, 'GRIDBREAK', FIELD.width / 2, 258, 104, PALETTE.text, 'center', '900');
  text(ctx, 'A turn-based tactics campaign where every turn is priced.', FIELD.width / 2, 306, 26, PALETTE.squad, 'center', '600');
  text(ctx, `${app.campaign.missions.length} missions across ${app.campaign.regions.length} regions.`, FIELD.width / 2, 362, 22, PALETTE.muted, 'center', '500');
  box(ctx, FIELD.width / 2 - 210, 414, 420, 54, null, PALETTE.boardEdge, 2, 10);
  text(ctx, 'ENTER  begin   ·   C  campaign', FIELD.width / 2, 449, 21, PALETTE.text, 'center', '700', MONO);
  text(ctx, 'Mouse or keyboard. Every battle saves as you go.', FIELD.width / 2, 502, 17, PALETTE.dim, 'center', '500');
}

// ---------------------------------------------------------------- campaign

function drawCampaign(ctx, app) {
  const { campaign } = app;
  drawTopBar(ctx, app, 'Campaign', 'Pick a region. Missions open in order.', {
    value: `${app.campaign.save.cleared.length}/${campaign.missions.length}`,
    label: 'MISSIONS CLEARED',
    color: PALETTE.squad,
  });
  const cardW = 396;
  const cardH = 232;
  const gap = 22;
  const left = (FIELD.width - (cardW * 3 + gap * 2)) / 2;
  campaign.regions.forEach((region, index) => {
    const col = index % 3;
    const row = Math.floor(index / 3);
    const x = left + col * (cardW + gap);
    const y = 150 + row * (cardH + gap);
    const missions = campaign.missions.filter((mission) => mission.region === index);
    const cleared = missions.filter((mission) => app.campaign.isCleared(mission)).length;
    const open = missions.find((mission) => app.campaign.isOpen(mission));
    const selected = app.regionCursor === index;
    box(ctx, x, y, cardW, cardH, PALETTE.panel, selected ? PALETTE.squad : PALETTE.panelEdge, selected ? 3 : 2, 12);
    text(ctx, region.name, x + 22, y + 46, 26, PALETTE.text, 'left', '800');
    text(ctx, region.terrain, x + 22, y + 76, 17, PALETTE.muted, 'left', '500');
    text(ctx, `${cleared}/${missions.length} cleared`, x + cardW - 22, y + 76, 18, cleared === missions.length ? PALETTE.gold : PALETTE.squad, 'right', '700', MONO);
    // One dot per mission: cleared, the next open one, or still locked.
    const pitch = (cardW - 44) / missions.length;
    missions.forEach((m, i) => {
      const done = app.campaign.isCleared(m);
      const isOpen = app.campaign.isOpen(m);
      box(ctx, x + 22 + i * pitch, y + 94, pitch - 3, 12, done ? PALETTE.squad : isOpen ? PALETTE.gold : '#26303d', null, 0, 3);
    });
    const op = missions.find((mission) => mission.op);
    text(ctx, op ? `Operation: ${op.name}` : '', x + 22, y + 136, 16, PALETTE.gold, 'left', '600');
    const allCleared = cleared === missions.length;
    text(ctx, open ? `Next: ${open.name}` : allCleared ? 'All missions cleared' : 'Locked: clear the region before', x + 22, y + 168, 18, allCleared ? PALETTE.gold : open ? PALETTE.text : PALETTE.dim, 'left', '600');
    if (open) text(ctx, `Par ${open.par} · ${open.roster.length} foes · ${open.board.w}x${open.board.h}`, x + 22, y + 194, 16, PALETTE.muted, 'left', '500', MONO);
  });
  // The focused mission strip: the selected region's next mission with its solver figure.
  const missions = campaign.missions.filter((mission) => mission.region === app.regionCursor);
  const next = missions.find((mission) => app.campaign.isOpen(mission));
  const y = 640;
  box(ctx, 24, y, FIELD.width - 48, 58, PALETTE.panel, PALETTE.panelEdge, 2, 10);
  if (next) {
    const solved = app.solverFor(next);
    text(ctx, `${next.name} - ${next.headline}`, 44, y + 36, 20, PALETTE.text, 'left', '600');
    text(ctx, `Par ${next.par} · Solver ${solved.won ? solved.turns : 'loss'} · ${solved.won ? 'winnable by the plain plan' : 'the plain plan fails'}`, FIELD.width - 44, y + 36, 20, PALETTE.gold, 'right', '700', MONO);
  } else {
    text(ctx, 'This region is cleared.', 44, y + 36, 20, PALETTE.muted, 'left', '600');
  }
  drawBottomBar(ctx, '← → choose a region   ·   ENTER open its next mission   ·   T title');
}

// ---------------------------------------------------------------- battle

function drawBattle(ctx, app) {
  const { battle, view } = app;
  const mission = battle.mission;
  drawTopBar(ctx, app, mission.name, mission.headline, {
    value: `T${battle.round}/${app.roundLimit}`,
    label: goalText(battle),
    color: battle.goal === GOAL_LOST ? PALETTE.cinder : PALETTE.text,
  });

  drawBoard(ctx, app);
  drawPanel(ctx, app);
  drawCrisis(ctx, app);
  drawBottomBar(ctx, 'Click a tile to move · click a foe to strike · 1 2 3 abilities · SPACE wait');

  if (battle.goal !== GOAL_NONE) {
    const won = battle.goal !== GOAL_LOST;
    ctx.fillStyle = 'rgba(11, 15, 22, 0.78)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    box(ctx, 340, 210, 600, 300, PALETTE.panel, won ? PALETTE.squad : PALETTE.cinder, 3, 16);
    text(ctx, won ? 'MISSION CLEARED' : 'SQUAD DOWN', FIELD.width / 2, 290, 44, won ? PALETTE.squad : PALETTE.cinder, 'center', '900');
    text(ctx, goalText(battle), FIELD.width / 2, 340, 24, PALETTE.text, 'center', '600');
    text(ctx, `Turns ${battle.round} · Par ${mission.par}`, FIELD.width / 2, 390, 24, PALETTE.gold, 'center', '700', MONO);
    text(ctx, 'ENTER continue', FIELD.width / 2, 462, 22, PALETTE.muted, 'center', '600');
  }
}

function drawBoard(ctx, app) {
  const { battle, view } = app;
  const active = view.active;
  const map = battle.map;
  const frame = boardFrame(map.w, map.h);
  const S = frame.size;

  box(ctx, BOARD.x - 8, BOARD.y - 8, BOARD.w + 16, BOARD.h + 16, PALETTE.board, PALETTE.boardEdge, 2, 12);

  const reach = view.reach;
  const targets = view.targetSet;
  for (const tile of map.tiles) {
    const x = frame.x + tile.x * S;
    const y = frame.y + tile.y * S;
    // A faint checker keeps the grid readable on open ground without adding a second colour.
    ctx.fillStyle = TERRAIN_FILL[tile.terrain] ?? ((tile.x + tile.y) % 2 === 0 ? PALETTE.tile : PALETTE.tileAlt);
    ctx.fillRect(x + 1, y + 1, S - 2, S - 2);
    drawTerrainMark(ctx, tile, x, y, S);
    ctx.strokeStyle = '#0d131c';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, S - 1, S - 1);
    // Reach overlay: where this unit can step.
    if (reach && reach.has(`${tile.x},${tile.y}`)) {
      ctx.fillStyle = 'rgba(63, 208, 201, 0.22)';
      ctx.fillRect(x + 3, y + 3, S - 6, S - 6);
      ctx.strokeStyle = 'rgba(63, 208, 201, 0.75)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 3, y + 3, S - 6, S - 6);
    }
    // Target overlay: foes in reach turn red.
    const foe = battle.units.find((unit) => unit.alive && unit.x === tile.x && unit.y === tile.y);
    if (targets && foe && targets.includes(foe.id)) {
      ctx.fillStyle = 'rgba(255, 84, 104, 0.3)';
      ctx.fillRect(x + 3, y + 3, S - 6, S - 6);
      ctx.strokeStyle = PALETTE.cinder;
      ctx.lineWidth = 3;
      ctx.strokeRect(x + 3, y + 3, S - 6, S - 6);
    }
  }

  // Cinder intent: a dashed arrow from each foe to the tile it will take, ending on that tile.
  for (const [id, plan] of battle.plans) {
    const foe = battle.units.find((unit) => unit.id === id);
    if (!foe || !foe.alive) continue;
    const fx = frame.x + foe.x * S + S / 2;
    const fy = frame.y + foe.y * S + S / 2;
    if (plan.x !== foe.x || plan.y !== foe.y) {
      const tx = frame.x + plan.x * S + S / 2;
      const ty = frame.y + plan.y * S + S / 2;
      arrowDashed(ctx, fx, fy, tx, ty, 'rgba(255, 84, 104, 0.7)');
    }
    if (plan.attacking) {
      // A crosshair on the tile it will strike: the threat is on a place, not a guess.
      const target = battle.units.find((unit) => unit.id === plan.target);
      if (target && target.alive) {
        const tx = frame.x + target.x * S;
        const ty = frame.y + target.y * S;
        ctx.strokeStyle = PALETTE.cinder;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(tx + S * 0.12, ty + S * 0.12);
        ctx.lineTo(tx + S * 0.3, ty + S * 0.3);
        ctx.moveTo(tx + S * 0.88, ty + S * 0.12);
        ctx.lineTo(tx + S * 0.7, ty + S * 0.3);
        ctx.moveTo(tx + S * 0.12, ty + S * 0.88);
        ctx.lineTo(tx + S * 0.3, ty + S * 0.7);
        ctx.moveTo(tx + S * 0.88, ty + S * 0.88);
        ctx.lineTo(tx + S * 0.7, ty + S * 0.7);
        ctx.stroke();
      }
    }
  }

  // Units, the active one ringed in gold.
  for (const unit of battle.units) {
    if (!unit.alive) continue;
    const cx = frame.x + unit.x * S + S / 2;
    const cy = frame.y + unit.y * S + S / 2;
    const isActive = active && unit.id === active.id;
    if (isActive) {
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, S * 0.4, 0, Math.PI * 2);
      ctx.stroke();
      // A small triangle above the active unit.
      ctx.fillStyle = PALETTE.gold;
      ctx.beginPath();
      ctx.moveTo(cx, cy - S * 0.46);
      ctx.lineTo(cx - 7, cy - S * 0.56);
      ctx.lineTo(cx + 7, cy - S * 0.56);
      ctx.closePath();
      ctx.fill();
    }
    unitGlyph(ctx, unit.cls, unit.side, cx, cy, S * 0.26);
    // HP bar under each unit, with its number.
    const ratio = unit.hp / unit.maxHp;
    const bw = S * 0.66;
    const by = cy + S * 0.3;
    ctx.fillStyle = '#0b0f16';
    ctx.fillRect(cx - bw / 2, by, bw, 8);
    // Squad bars never use Cinder's red: a wounded ally reads orange, so red always means foe.
    ctx.fillStyle = unit.side === 'squad' ? (ratio > 0.5 ? PALETTE.squad : ratio > 0.25 ? PALETTE.gold : PALETTE.heat) : PALETTE.cinder;
    ctx.fillRect(cx - bw / 2, by, bw * ratio, 8);
    // The label never slides under the crisis strip: the bottom row clamps to the board's edge.
    outlineText(ctx, `${unit.hp}`, cx, Math.min(by + 22, BOARD.y + BOARD.h + 4), 15, isActive ? PALETTE.gold : '#ffffff');
    if (unit.mark > 0) {
      ctx.fillStyle = PALETTE.gold;
      ctx.beginPath();
      ctx.arc(cx + S * 0.26, cy - S * 0.26, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // The hovered tile: a bright outline and, over a target, the exact damage preview.
  if (view.hover) {
    const { x, y } = view.hover;
    const px = frame.x + x * S;
    const py = frame.y + y * S;
    ctx.strokeStyle = PALETTE.text;
    ctx.lineWidth = 3;
    ctx.strokeRect(px + 2, py + 2, S - 4, S - 4);
    if (view.preview && view.preview.hit !== undefined) {
      const label = `-${view.preview.hit}`;
      const w = 86;
      box(ctx, px + S / 2 - w / 2, py - 46, w, 44, PALETTE.cinder, PALETTE.ink, 3, 10);
      text(ctx, label, px + S / 2, py - 12, 30, PALETTE.text, 'center', '800', MONO);
    } else if (view.preview && view.preview.cost !== undefined) {
      const label = `${view.preview.cost} AP`;
      box(ctx, px + S / 2 - 42, py - 38, 84, 34, PALETTE.squad, PALETTE.ink, 2, 8);
      text(ctx, label, px + S / 2, py - 13, 20, PALETTE.ink, 'center', '800', MONO);
    }
  }
}

/** The terrain's own mark: a chevron on high ground, a crack on scorched, a ring on the relay. */
function drawTerrainMark(ctx, tile, x, y, S) {
  if (tile.terrain === TERRAIN.high) {
    ctx.fillStyle = '#7fae8c';
    ctx.beginPath();
    ctx.moveTo(x + S / 2, y + S * 0.66);
    ctx.lineTo(x + S * 0.64, y + S * 0.42);
    ctx.lineTo(x + S * 0.36, y + S * 0.42);
    ctx.closePath();
    ctx.fill();
  } else if (tile.terrain === TERRAIN.hazard) {
    ctx.strokeStyle = '#c9576a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + S * 0.34, y + S * 0.3);
    ctx.lineTo(x + S * 0.46, y + S * 0.5);
    ctx.lineTo(x + S * 0.36, y + S * 0.62);
    ctx.lineTo(x + S * 0.48, y + S * 0.74);
    ctx.stroke();
  } else if (tile.terrain === TERRAIN.relay) {
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x + S / 2, y + S / 2, S * 0.22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + S / 2, y + S * 0.28);
    ctx.lineTo(x + S / 2, y + S * 0.72);
    ctx.stroke();
  }
}

/** Text with a dark outline, for numbers over busy tiles. */
function outlineText(ctx, value, x, y, size, color) {
  ctx.save();
  ctx.font = `800 ${size}px ui-monospace, "Cascadia Mono", Consolas, monospace`;
  ctx.textAlign = 'center';
  ctx.lineWidth = 3;
  ctx.strokeStyle = PALETTE.ink;
  ctx.strokeText(value, x, y);
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
  ctx.restore();
}

function arrowDashed(ctx, x1, y1, x2, y2, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2.5;
  ctx.setLineDash([7, 5]);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.setLineDash([]);
  const angle = Math.atan2(y2 - y1, x2 - x1);
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - 9 * Math.cos(angle - 0.5), y2 - 9 * Math.sin(angle - 0.5));
  ctx.lineTo(x2 - 9 * Math.cos(angle + 0.5), y2 - 9 * Math.sin(angle + 0.5));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawPanel(ctx, app) {
  const { battle, view } = app;
  const active = view.active;
  box(ctx, PANEL.x, PANEL.y, PANEL.w, PANEL.h, PALETTE.panel, PALETTE.panelEdge, 2, 12);
  const x = PANEL.x + 20;
  const width = PANEL.w - 40;

  if (active) {
    const stats = classStats(active.side, active.cls);
    text(ctx, active.side === 'squad' ? 'YOUR TURN' : 'CINDER', x, PANEL.y + 30, 14, active.side === 'squad' ? PALETTE.squad : PALETTE.cinder, 'left', '800');
    text(ctx, stats.name, x, PANEL.y + 66, 30, PALETTE.text, 'left', '800');
    text(ctx, `${active.x},${active.y} · move ${stats.move} · range ${stats.range}`, x + width, PANEL.y + 66, 15, PALETTE.muted, 'right', '500', MONO);
    bar(ctx, x, PANEL.y + 82, width, 22, active.hp / active.maxHp, active.side === 'squad' ? PALETTE.squad : PALETTE.cinder, '#26303d');
    text(ctx, `HP ${active.hp}/${active.maxHp}`, x + 8, PANEL.y + 99, 15, '#ffffff', 'left', '800', MONO);
    // AP pips.
    text(ctx, 'AP', x, PANEL.y + 132, 14, PALETTE.muted, 'left', '700');
    for (let index = 0; index < active.maxAp; index += 1) {
      box(ctx, x + 40 + index * 24, PANEL.y + 118, 18, 18, index < active.ap ? PALETTE.gold : '#26303d', null, 0, 4);
    }
    // Abilities.
    let ay = PANEL.y + 152;
    const abilities = abilityList(active);
    for (let index = 0; index < abilities.length; index += 1) {
      const key = abilities[index];
      const spec = ABILITIES[key];
      const cool = active.cooldowns[key] ?? 0;
      const usable = cool === 0 && active.ap >= spec.ap;
      box(ctx, x, ay, width, 44, usable ? '#1d2a38' : '#161d27', usable ? PALETTE.panelEdge : '#1c2530', 2, 8);
      text(ctx, `${index + 1}  ${spec.name}`, x + 12, ay + 28, 18, usable ? PALETTE.text : PALETTE.dim, 'left', '700');
      text(ctx, cool > 0 ? `cooldown ${cool}` : `${spec.ap} AP`, x + width - 12, ay + 28, 16, usable ? PALETTE.gold : PALETTE.dim, 'right', '600', MONO);
      ay += 52;
    }

    // Turn order strip, right under the abilities.
    const oy = ay + 22;
    text(ctx, 'TURN ORDER', x, oy, 13, PALETTE.muted, 'left', '800');
    let ox = x;
    for (const id of battle.queue.slice(0, 8)) {
      const unit = battle.units.find((u) => u.id === id);
      if (!unit || !unit.alive) continue;
      const isNow = unit.id === active.id;
      box(ctx, ox, oy + 12, 32, 32, isNow ? PALETTE.gold : unit.side === 'squad' ? PALETTE.squadDark : PALETTE.cinderDark, isNow ? PALETTE.text : null, 2, 6);
      text(ctx, unitTag(unit), ox + 16, oy + 35, 15, isNow ? PALETTE.ink : PALETTE.text, 'center', '800');
      ox += 38;
    }
    text(ctx, `Round ${battle.round}`, x + width, oy + 34, 15, PALETTE.muted, 'right', '600', MONO);

    // The resolution log: the last entries, newest last, each wrapped to the panel, with their exact numbers.
    const ly = oy + 66;
    text(ctx, 'RESOLUTION', x, ly, 13, PALETTE.muted, 'left', '800');
    const lines = battle.log.slice(-3);
    const iy = PANEL.y + PANEL.h - 132;
    let ry = ly + 22;
    for (let index = 0; index < lines.length; index += 1) {
      const isLast = index === lines.length - 1;
      for (const row of wrap(ctx, `› ${lines[index].text}`, width - 4, 13, isLast ? '700' : '500', 2)) {
        // The log never draws into the intent block below it.
        if (ry > iy - 8) break;
        text(ctx, row, x, ry, 13, isLast ? PALETTE.text : PALETTE.muted, 'left', isLast ? '700' : '500');
        ry += 18;
      }
      ry += 2;
    }
    // Cinder intent: each foe's plan in words, with the exact damage when it strikes this turn.
    text(ctx, 'CINDER INTENT', x, iy, 13, PALETTE.muted, 'left', '800');
    const threats = [];
    for (const [id, plan] of battle.plans) {
      const foe = battle.units.find((u) => u.id === id);
      const target = battle.units.find((u) => u.id === plan.target);
      if (!foe || !foe.alive || !target || !target.alive) continue;
      threats.push({ foe, target, plan, hit: plan.attacking ? damageFor(battle, foe, target).hit : null });
    }
    // Strikes first, hardest first: a mover's hit is not priced here, since it hits from a new tile.
    threats.sort((a, b) => (b.hit ?? -1) - (a.hit ?? -1));
    if (threats.length > 3) text(ctx, `+${threats.length - 3} more`, x + width, iy, 13, PALETTE.dim, 'right', '700');
    threats.slice(0, 3).forEach((row, index) => {
      const rowY = iy + 24 + index * 22;
      // The foe's HP separates two foes of one class (two Wisps read as Wi 8 and Wi 3).
      text(ctx, `${unitTag(row.foe)} ${row.foe.hp} → ${unitTag(row.target)}`, x, rowY, 16, PALETTE.cinder, 'left', '700', MONO);
      text(ctx, row.hit !== null ? `-${row.hit} HP` : `to ${row.plan.x},${row.plan.y}`, x + width, rowY, 16, row.hit !== null ? PALETTE.gold : PALETTE.muted, 'right', '700', MONO);
    });
    // Par and solver: the tables' figure and the plain plan's, never a grade.
    const solved = app.solverFor(battle.mission);
    text(ctx, `PAR ${battle.mission.par} · SOLVER ${solved.won ? solved.turns : 'LOSS'}`, x, PANEL.y + PANEL.h - 44, 19, PALETTE.gold, 'left', '800', MONO);
    text(ctx, `${battle.mission.roster.length} foes`, x + width, PANEL.y + PANEL.h - 44, 16, PALETTE.muted, 'right', '600', MONO);
    // Terrain legend, one line.
    let lx = x;
    for (const [kind, label] of TERRAIN_LEGEND) {
      ctx.fillStyle = TERRAIN_FILL[kind];
      ctx.fillRect(lx, PANEL.y + PANEL.h - 28, 14, 14);
      text(ctx, label, lx + 18, PANEL.y + PANEL.h - 16, 13, PALETTE.muted, 'left', '600');
      lx += 20 + label.length * 7 + 14;
    }
  }
}

/** A two-letter tag for a class, unique across both sides (Weaver is Wv, Wisp is Wi). */
function unitTag(unit) {
  const tags = { vanguard: 'Va', lancer: 'La', weaver: 'Wv', raider: 'Ra', archer: 'Ar', brute: 'Br', wisp: 'Wi' };
  return tags[unit.cls] ?? unit.cls.slice(0, 2);
}

// ---------------------------------------------------------------- the crisis strip

/**
 * The priced decision: when the active unit's last action spends its points, both branches are
 * shown with their exact prices, and only one of them happens.
 */
function drawCrisis(ctx, app) {
  const crisis = app.view.crisis;
  if (!crisis) return;
  const { x, y, w, h } = CRISIS;
  box(ctx, x, y, w, h, '#141b26', PALETTE.gold, 3, 12);
  text(ctx, 'THE PRICE · LAST ACTION', x + 16, y + 24, 13, PALETTE.gold, 'left', '800');
  // Branch A: the action.
  box(ctx, x + 10, y + 32, w - 20, 38, '#1f2a38', PALETTE.squad, 2, 8);
  text(ctx, crisis.aTitle, x + 22, y + 57, 18, PALETTE.text, 'left', '700');
  text(ctx, crisis.aPrice, x + w - 22, y + 58, 26, PALETTE.squad, 'right', '800', MONO);
  // Branch B: what is lost.
  box(ctx, x + 10, y + 72, w - 20, 34, '#231820', PALETTE.cinder, 2, 8);
  text(ctx, crisis.bTitle, x + 22, y + 94, 15, PALETTE.cinder, 'left', '700');
  text(ctx, crisis.bPrice, x + w - 22, y + 95, 22, PALETTE.cinder, 'right', '800', MONO);
}

// ---------------------------------------------------------------- debrief

function drawDebrief(ctx, app) {
  const { battle } = app;
  const mission = battle.mission;
  const won = battle.goal !== GOAL_LOST;
  const foesLeft = battle.units.filter((u) => u.side === 'cinder' && u.alive).length;
  const outcome = !won ? goalText(battle) : battle.mission.objective === 'relay' && battle.goal === 2 ? 'Relay held' : foesLeft === 0 ? 'Cinder broken' : `Squad withdrew with ${foesLeft} Cinder left`;
  drawTopBar(ctx, app, 'Debrief', mission.name, { value: won ? 'CLEARED' : 'LOST', label: 'RESULT', color: won ? PALETTE.squad : PALETTE.cinder });
  box(ctx, 24, 140, FIELD.width - 48, FIELD.height - 200, PALETTE.panel, PALETTE.panelEdge, 2, 12);
  text(ctx, won ? 'Mission cleared' : 'Run over', 56, 210, 40, won ? PALETTE.squad : PALETTE.cinder, 'left', '900');
  text(ctx, outcome, 56, 246, 20, PALETTE.text, 'left', '600');
  text(ctx, `Turns ${battle.round} of ${app.roundLimit} · Par ${mission.par} · Solver ${app.solverFor(mission).won ? app.solverFor(mission).turns : 'loss'}`, 56, 284, 20, PALETTE.gold, 'left', '700', MONO);
  text(ctx, 'THE LEDGER - every hit, with its exact terms', 56, 328, 16, PALETTE.muted, 'left', '800');
  const rows = battle.ledger.slice(-6);
  let ry = 360;
  for (const line of rows) {
    const color = line.kind === 'hit' ? PALETTE.text : line.kind === 'down' ? PALETTE.cinder : PALETTE.muted;
    for (const row of wrap(ctx, line.text, FIELD.width - 160, 16, '500', 1)) {
      text(ctx, row, 56, ry, 16, color, 'left', '500');
      ry += 26;
    }
  }
  const dealt = battle.ledger.filter((l) => l.kind === 'hit').reduce((sum, l) => sum + (l.hit ?? 0), 0);
  const downed = battle.ledger.filter((l) => l.kind === 'down').length;
  ctx.fillStyle = PALETTE.panelEdge;
  ctx.fillRect(56, ry + 14, FIELD.width - 112, 2);
  text(ctx, `Squad HP ${battle.units.filter((u) => u.side === 'squad' && u.alive).reduce((sum, u) => sum + u.hp, 0)} · Cinder HP ${battle.units.filter((u) => u.side === 'cinder' && u.alive).reduce((sum, u) => sum + u.hp, 0)} · hits ${battle.ledger.filter((l) => l.kind === 'hit').length} · damage ${dealt} · units down ${downed}`, 56, ry + 52, 18, PALETTE.muted, 'left', '600', MONO);
  // Where this mission sits in its region: the count, the bar and the next mission.
  const region = app.campaign.regions[mission.region];
  const regionMissions = app.campaign.missions.filter((m) => m.region === mission.region);
  const cleared = regionMissions.filter((m) => app.campaign.isCleared(m)).length;
  const next = regionMissions.find((m) => app.campaign.isOpen(m));
  const fy = FIELD.height - 92;
  text(ctx, `${region.name} · ${cleared}/${regionMissions.length} cleared`, 56, fy, 15, PALETTE.muted, 'left', '700');
  bar(ctx, 56, fy + 12, 300, 12, cleared / regionMissions.length, PALETTE.squad, '#26303d');
  text(ctx, next ? `Next: ${next.name}` : 'Region cleared', FIELD.width - 56, fy + 20, 17, PALETTE.gold, 'right', '700');
  drawBottomBar(ctx, 'ENTER continue to the campaign');
}
