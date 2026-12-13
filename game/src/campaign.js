// The campaign: progress and the save state. One save holds which missions are cleared, the
// best solver figure seen, and the battle in progress; the same save drives every screen, so a
// screenshot set taken from it shows one continuous state.

import { SAVE_KEY, SAVE_FORMAT } from './config.js';
import { GOAL_LOST } from './battle.js';
import { buildCampaign } from './tables.js';

/** A fresh save: nothing cleared, the first mission open. */
export function newSave(campaign) {
  return {
    format: SAVE_FORMAT,
    seed: 1,
    cleared: [],
    best: {},
    current: campaign.missions[0].id,
    updated: 0,
  };
}

/** Read the save from localStorage, or make a fresh one. */
export function loadSave(campaign) {
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (raw) {
      const save = JSON.parse(raw);
      if (save && save.format === SAVE_FORMAT && Array.isArray(save.cleared)) return save;
    }
  } catch {
    // Storage can be off or hold junk: a fresh save is always safe.
  }
  return newSave(campaign);
}

/** Write the save, quietly: a private window just keeps it for this visit. */
export function storeSave(save) {
  try {
    save.updated = Date.now();
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // No storage: the campaign lasts this visit only.
  }
}

/** The campaign and the save, with the small queries the screens need. */
export function createCampaign() {
  const campaign = buildCampaign();
  const save = loadSave(campaign);
  const byId = new Map(campaign.missions.map((mission) => [mission.id, mission]));

  /** A mission is open when it is not cleared, and it is the first or the one before it is. */
  function isOpen(mission) {
    if (isCleared(mission)) return false;
    const index = campaign.missions.indexOf(mission);
    return index === 0 || save.cleared.includes(campaign.missions[index - 1].id);
  }

  function isCleared(mission) {
    return save.cleared.includes(mission.id);
  }

  /** Mark a mission cleared (once) and move the pointer to the next one. A lost run clears nothing. */
  function clear(battleOrMission) {
    if (battleOrMission.goal !== undefined && battleOrMission.goal === GOAL_LOST) return;
    const mission = battleOrMission.mission ?? battleOrMission;
    if (save.cleared.includes(mission.id)) return;
    save.cleared.push(mission.id);
    const index = campaign.missions.indexOf(mission);
    const next = campaign.missions[index + 1];
    save.current = next ? next.id : mission.id;
    storeSave(save);
  }

  function missionById(id) {
    return byId.get(id) ?? campaign.missions[0];
  }

  function persist() {
    storeSave(save);
  }

  /**
   * A fixed save for the screenshot scenes: the same seed always clears the same prefix of the
   * campaign, so all four captures come from one state.
   */
  function useFixture(seed = 7) {
    const count = 40 + (seed % 10);
    save.cleared = campaign.missions.slice(0, count).map((mission) => mission.id);
    save.best = {};
    save.current = campaign.missions[count].id;
    save.updated = 0;
  }

  return { regions: campaign.regions, missions: campaign.missions, save, isOpen, isCleared, clear, missionById, persist, useFixture };
}
