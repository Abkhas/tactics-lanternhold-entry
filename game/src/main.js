// The app: screens, input handling and the loop. This is the only module that touches the DOM,
// storage and the clock; the rules live in battle.js and the drawing in render.js.

import { ROUND_LIMIT, SIDE_CINDER, SIDE_SQUAD } from './config.js';
import {
  GOAL_LOST, GOAL_NONE, activeUnit, attack, canUseAbility, checkGoal, createBattle, damageFor,
  endTurn, inRange, moveUnit, reachable, runCinderTurn, useAbility,
} from './battle.js';
import { createCampaign } from './campaign.js';
import { attachInput } from './input.js';
import {
  SCREEN_BATTLE, SCREEN_CAMPAIGN, SCREEN_DEBRIEF, SCREEN_TITLE, boardFrame, createRenderer,
} from './render.js';
import { solverFor } from './simulation.js';
import { abilityList } from './units.js';
import { installShots } from './shots.js';

export function createApp(canvas) {
  const renderer = createRenderer(canvas);
  const campaign = createCampaign();
  const app = {
    screen: SCREEN_TITLE,
    campaign,
    battle: null,
    regionCursor: 0,
    solverFor,
    roundLimit: ROUND_LIMIT,
    view: { active: null, reach: null, targetSet: null, hover: null, preview: null, selectedId: null, crisis: null, dimmed: null },
  };

  const input = attachInput(canvas, (action) => handle(app, action));
  const rawDraw = renderer.draw;
  renderer.draw = (a) => {
    rawDraw(a);
    input.setView(...viewTransform(canvas));
  };

  function loop(now = 0) {
    // Cinder acts on its own turns, a step at a time so the player can watch it.
    const battle = app.battle;
    if (app.screen === SCREEN_BATTLE && battle && battle.goal === GOAL_NONE) {
      const active = activeUnit(battle);
      if (active && active.side === SIDE_CINDER && now - (app.cinderAt ?? 0) > 650) {
        app.cinderAt = now;
        runCinderTurn(battle, active);
        endTurn(battle);
        checkGoal(battle);
        if (battle.goal !== GOAL_NONE) app.campaign.clear(battle);
      }
    }
    refreshView(app);
    renderer.draw(app);
    requestAnimationFrame(loop);
  }

  // The save may already have a run in progress: go straight back to it.
  if (campaign.save.current) {
    const mission = campaign.missionById(campaign.save.current);
    if (mission) {
      app.battle = createBattle(mission);
      app.screen = SCREEN_BATTLE;
    }
  }
  installShots(app);
  requestAnimationFrame(loop);
  return app;
}

function viewTransform(canvas) {
  const ratio = window.devicePixelRatio || 1;
  const width = canvas.width / ratio;
  const height = canvas.height / ratio;
  const scale = Math.min(width / 1280, height / 720);
  return [scale * ratio, ((width - 1280 * scale) / 2) * ratio, ((height - 720 * scale) / 2) * ratio];
}

/** Recompute what the board should show for the current battle state. */
function refreshView(app) {
  const battle = app.battle;
  const view = app.view;
  view.hover = view.hoverRaw ?? null;
  if (!battle) {
    view.active = null;
    view.reach = null;
    view.targetSet = null;
    view.crisis = null;
    return;
  }
  const active = activeUnit(battle);
  view.active = active;
  view.selectedId = active?.id ?? null;
  view.reach = active && active.side === SIDE_SQUAD ? reachable(battle, active) : null;
  view.targetSet = active && active.side === SIDE_SQUAD
    ? battle.units.filter((unit) => unit.alive && unit.side === SIDE_CINDER && inRange(battle, active, unit)).map((unit) => unit.id)
    : null;
  view.crisis = crisisFor(app, active);
  view.dimmed = battle.units.filter((unit) => !unit.alive).map((unit) => unit.id);

  // The hovered tile: damage preview over a foe in reach, else a move price.
  view.preview = null;
  if (active && view.hover) {
    const foe = battle.units.find((unit) => unit.alive && unit.x === view.hover.x && unit.y === view.hover.y);
    if (foe && active.side === SIDE_SQUAD && inRange(battle, active, foe)) {
      const { hit, terms } = damageFor(battle, active, foe);
      view.preview = { hit, terms };
    } else if (view.reach && view.reach.has(`${view.hover.x},${view.hover.y}`)) {
      view.preview = { cost: view.reach.get(`${view.hover.x},${view.hover.y}`) };
    }
  }
}

/**
 * The crisis card: only when the last action is being spent, so one branch really is lost.
 * Branch A is the action now legal; branch B is the foe reply it rules out.
 */
function crisisFor(app, active) {
  const battle = app.battle;
  if (!active || active.side !== SIDE_SQUAD || battle.goal !== GOAL_NONE) return null;
  const foes = battle.units.filter((unit) => unit.alive && unit.side === SIDE_CINDER);
  if (foes.length === 0) return null;
  const hurt = battle.units.filter((unit) => unit.alive && unit.side === SIDE_SQUAD).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
  const lowest = foes.slice().sort((a, b) => a.hp - b.hp)[0];
  const killable = foes.filter((foe) => inRange(battle, active, foe) && foe.hp <= damageFor(battle, active, foe).hit);
  if (killable.length > 0 && active.ap <= 2) {
    // The kill is certain (hp <= hit), so the two branches are: it dies now, or it hits you.
    const kill = killable.sort((a, b) => a.hp - b.hp)[0];
    const incoming = damageFor(battle, kill, active).hit;
    return {
      aTitle: `Strike ${kill.hp} HP foe - it goes down`,
      aPrice: `${damageFor(battle, active, kill).hit} DMG`,
      bTitle: 'Hold back - it stays up and hits you',
      bPrice: `-${incoming} HP`,
    };
  }
  if (active.ap <= 2) {
    const nearest = foes.slice().sort((a, b) => Math.abs(a.x - active.x) + Math.abs(a.y - active.y) - (Math.abs(b.x - active.x) + Math.abs(b.y - active.y)))[0];
    const incoming = damageFor(battle, nearest, active).hit;
    return {
      aTitle: `Wait here - the nearest foe closes in`,
      aBody: `It plans to hit you this round.`,
      aPrice: `-${incoming} HP`,
      bTitle: `Step away - it must spend its turn moving instead`,
      bPrice: 'NO HIT',
    };
  }
  return null;
}

function handle(app, action) {
  if (action.type === 'hover') {
    app.view.hoverRaw = action.x === null ? null : frameToTile(app, action.x, action.y);
    return;
  }
  if (app.screen === SCREEN_TITLE) return handleTitle(app, action);
  if (app.screen === SCREEN_CAMPAIGN) return handleCampaign(app, action);
  if (app.screen === SCREEN_BATTLE) return handleBattle(app, action);
  if (app.screen === SCREEN_DEBRIEF) {
    if ((action.type === 'key' && (action.key === 'enter' || action.key === ' ')) || action.type === 'click') {
      app.screen = SCREEN_CAMPAIGN;
      app.battle = null;
      app.campaign.save.current = null;
      app.campaign.persist();
    }
  }
}

function handleTitle(app, action) {
  if (action.type === 'key' && (action.key === 'enter' || action.key === ' ')) {
    app.screen = SCREEN_CAMPAIGN;
  } else if (action.type === 'key' && action.key === 'c') {
    app.screen = SCREEN_CAMPAIGN;
  }
}

function handleCampaign(app, action) {
  if (action.type === 'key') {
    if (action.key === 'arrowleft') app.regionCursor = (app.regionCursor + 5) % 6;
    else if (action.key === 'arrowright') app.regionCursor = (app.regionCursor + 1) % 6;
    else if (action.key === 't') app.screen = SCREEN_TITLE;
    else if (action.key === 'enter' || action.key === ' ') openNext(app);
  } else if (action.type === 'click') {
    // Click a region card: select it, open its next mission on a second click.
    const card = regionAt(app, action.x, action.y);
    if (card !== null) {
      if (card === app.regionCursor) openNext(app);
      else app.regionCursor = card;
    }
  }
}

function regionAt(app, x, y) {
  const cardW = 396;
  const cardH = 232;
  const gap = 22;
  const left = (1280 - (cardW * 3 + gap * 2)) / 2;
  for (let index = 0; index < 6; index += 1) {
    const col = index % 3;
    const row = Math.floor(index / 3);
    const cx = left + col * (cardW + gap);
    const cy = 150 + row * (cardH + gap);
    if (x >= cx && x <= cx + cardW && y >= cy && y <= cy + cardH) return index;
  }
  return null;
}

function openNext(app) {
  const index = app.regionCursor;
  const missions = app.campaign.missions.filter((mission) => mission.region === index);
  const next = missions.find((mission) => app.campaign.isOpen(mission));
  if (!next) return;
  app.battle = createBattle(next);
  app.campaign.save.current = next.id;
  app.campaign.persist();
  app.screen = SCREEN_BATTLE;
}

function frameToTile(app, x, y) {
  const battle = app.battle;
  if (!battle) return null;
  const frame = boardFrame(battle.map.w, battle.map.h);
  if (x < frame.x || y < frame.y || x > frame.x + frame.w || y > frame.y + frame.h) return null;
  return { x: Math.floor((x - frame.x) / frame.size), y: Math.floor((y - frame.y) / frame.size) };
}

function handleBattle(app, action) {
  const battle = app.battle;
  if (battle.goal !== GOAL_NONE) {
    if ((action.type === 'key' && (action.key === 'enter' || action.key === ' ')) || action.type === 'click') {
      app.campaign.clear(battle);
      app.screen = SCREEN_DEBRIEF;
    }
    return;
  }
  const active = activeUnit(battle);
  if (!active) return;

  if (action.type === 'key') {
    if (action.key === ' ') {
      endTurn(battle);
      if (battle.goal !== GOAL_NONE) finishIfOver(app);
      return;
    }
    if (action.key === 'h') {
      app.view.hold = true;
      return;
    }
    if (active.side === SIDE_SQUAD) {
      // 1-4 pick from the panel's own list for this unit, in the order it shows them.
      const owned = abilityList(active);
      const key = owned[Number(action.key) - 1];
      if (key) {
        const target = pickAbilityTarget(battle, active, key);
        if (target) {
          useAbility(battle, active, key, target);
          afterAction(app);
        }
      }
    }
    return;
  }

  if (action.type === 'click') {
    const tile = frameToTile(app, action.x, action.y);
    if (!tile) return;
    const unit = battle.units.find((u) => u.alive && u.x === tile.x && u.y === tile.y);
    if (active.side === SIDE_SQUAD) {
      if (unit && unit.side === SIDE_CINDER && inRange(battle, active, unit)) {
        attack(battle, active, unit);
        afterAction(app);
        return;
      }
      const cost = reachable(battle, active).get(`${tile.x},${tile.y}`);
      if (cost !== undefined && cost <= active.ap) {
        moveUnit(battle, active, tile.x, tile.y);
        afterAction(app);
      }
    }
  }
}

function pickAbilityTarget(battle, unit, key) {
  if (key === 'mend') {
    return battle.units.filter((u) => u.alive && u.side === unit.side && u.hp < u.maxHp).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)
      .find((target) => canUseAbility(battle, unit, key, target)) ?? null;
  }
  return battle.units.filter((u) => u.alive && u.side !== unit.side && canUseAbility(battle, unit, key, u))
    .sort((a, b) => a.hp - b.hp)[0] ?? null;
}

/** After a squad action, run Cinder's turns back to the squad, then check for the end. */
function afterAction(app) {
  const battle = app.battle;
  checkGoal(battle);
  if (battle.goal !== GOAL_NONE) {
    finishIfOver(app);
    return;
  }
  if (activeUnit(battle)?.side === SIDE_SQUAD) return;
  endTurn(battle);
}

function finishIfOver(app) {
  const battle = app.battle;
  if (battle && battle.goal !== GOAL_NONE) app.campaign.clear(battle);
}
