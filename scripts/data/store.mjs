import {
  ASSETS,
  FLAGS,
  HOOKS,
  MODULE_ID,
  SETTINGS
} from "../constants.mjs";
import { extractActorSnapshot, mergeResyncedSnapshot } from "./extractor.mjs";

const DB_JOURNAL_NAME = "Redcrown Bestiary (GM Database)";

/**
 * Strip all unrevealed, locked, redacted, and GM-only fields from a single entry
 * so players never receive spoiler data in their client state.
 *
 * @param {object} entry
 * @returns {object|null} Returns null if the creature is not discovered.
 */
export function sanitizeEntryForPlayers(entry) {
  if (!entry || !entry.visibility?.discovered) return null;

  const vis = entry.visibility;
  const unlockedBlocks = vis.blocks ?? {};
  const blocks = {};

  if (unlockedBlocks[1]) {
    blocks[1] = foundry.utils.deepClone(entry.blocks?.[1] ?? {});
  }

  if (unlockedBlocks[2]) {
    const b2 = entry.blocks?.[2] ?? {};
    blocks[2] = {
      immunities: (b2.immunities ?? []).filter((i) => !i.hidden),
      weaknesses: (b2.weaknesses ?? []).filter((w) => !w.hidden),
      resistances: (b2.resistances ?? []).filter((r) => !r.hidden)
    };
  }

  if (unlockedBlocks[3]) {
    blocks[3] = foundry.utils.deepClone(entry.blocks?.[3] ?? {});
  }

  if (unlockedBlocks[4]) {
    blocks[4] = foundry.utils.deepClone(entry.blocks?.[4] ?? {});
  }

  if (unlockedBlocks[5]) {
    blocks[5] = foundry.utils.deepClone(entry.blocks?.[5] ?? {});
  }

  if (unlockedBlocks[6]) {
    blocks[6] = foundry.utils.deepClone(entry.blocks?.[6] ?? {});
  }

  if (unlockedBlocks[7]) {
    const b7 = entry.blocks?.[7] ?? {};
    blocks[7] = {
      skills: (b7.skills ?? []).filter((s) => !s.hidden)
    };
  }

  if (unlockedBlocks[8]) {
    const b8 = entry.blocks?.[8] ?? {};
    blocks[8] = {
      strikes: (b8.strikes ?? []).filter((s) => !s.hidden),
      actions: (b8.actions ?? []).filter((a) => !a.hidden),
      reactions: (b8.reactions ?? []).filter((r) => !r.hidden),
      passives: (b8.passives ?? []).filter((p) => !p.hidden),
      spellcasting: (b8.spellcasting ?? [])
        .filter((sc) => !sc.hidden)
        .map((sc) => ({
          ...sc,
          spells: (sc.spells ?? []).filter((sp) => !sp.hidden)
        }))
    };
  }

  return {
    id: entry.id,
    updatedAt: entry.updatedAt,
    name: vis.nameRevealed
      ? entry.name
      : (entry.maskedName || game.i18n.localize("REDCROWN_BESTIARY.Identity.UnknownCreature")),
    category: vis.traitsRevealed ? entry.category : game.i18n.localize("REDCROWN_BESTIARY.Identity.Uncategorized"),
    img: entry.img || ASSETS.UNKNOWN_CREATURE,
    level: vis.traitsRevealed ? entry.level : null,
    rarity: vis.traitsRevealed ? entry.rarity : null,
    size: vis.traitsRevealed ? entry.size : null,
    traits: vis.traitsRevealed ? [...(entry.traits ?? [])] : [],
    visibility: {
      discovered: true,
      nameRevealed: Boolean(vis.nameRevealed),
      traitsRevealed: Boolean(vis.traitsRevealed),
      loreRevealed: Boolean(vis.loreRevealed),
      blocks: {
        1: Boolean(unlockedBlocks[1]),
        2: Boolean(unlockedBlocks[2]),
        3: Boolean(unlockedBlocks[3]),
        4: Boolean(unlockedBlocks[4]),
        5: Boolean(unlockedBlocks[5]),
        6: Boolean(unlockedBlocks[6]),
        7: Boolean(unlockedBlocks[7]),
        8: Boolean(unlockedBlocks[8])
      }
    },
    blocks,
    lore: vis.loreRevealed
      ? {
          epigraph: entry.lore?.epigraph ?? "",
          epigraphAuthor: entry.lore?.epigraphAuthor ?? "",
          general: entry.lore?.general ?? ""
        }
      : {
          epigraph: "",
          epigraphAuthor: "",
          general: ""
        }
  };
}

/**
 * Build the complete sanitized player projection map from the GM master map.
 * @param {Record<string, object>} masterEntries
 * @returns {Record<string, object>}
 */
function buildPlayerProjection(masterEntries = {}) {
  const projected = {};
  for (const [id, entry] of Object.entries(masterEntries)) {
    const clean = sanitizeEntryForPlayers(entry);
    if (clean) projected[id] = clean;
  }
  return projected;
}

/**
 * Redcrown Bestiary persistence & sync manager.
 * - GM Master Data: Stored in a GM-only JournalEntry (ownership.default = NONE).
 * - Player Data: Stored as a sanitized projection in world setting `playerSnapshot`.
 */
export const BestiaryStore = {
  /**
   * Register module settings during the `init` hook.
   */
  registerSettings() {
    game.settings.register(MODULE_ID, SETTINGS.PLAYER_SNAPSHOT, {
      name: "Redcrown Bestiary Player Projection",
      scope: "world",
      config: false,
      type: Object,
      default: { version: 1, updatedAt: 0, entries: {} },
      onChange: () => {
        Hooks.callAll(HOOKS.UPDATED);
      }
    });

    game.settings.register(MODULE_ID, SETTINGS.VIEW_MODE, {
      name: "Redcrown Bestiary View Mode",
      scope: "client",
      config: false,
      type: String,
      default: "gm"
    });
  },

  /**
   * Get the active view mode ("gm" | "player"). Non-GMs are strictly locked to "player".
   * @returns {"gm"|"player"}
   */
  getViewMode() {
    if (!game.user?.isGM) return "player";
    const stored = game.settings.get(MODULE_ID, SETTINGS.VIEW_MODE);
    return stored === "player" ? "player" : "gm";
  },

  /**
   * Set the GM's active view mode ("gm" or "player" preview).
   * @param {"gm"|"player"} mode
   */
  async setViewMode(mode) {
    if (!game.user?.isGM) return;
    const normalized = mode === "player" ? "player" : "gm";
    await game.settings.set(MODULE_ID, SETTINGS.VIEW_MODE, normalized);
    Hooks.callAll(HOOKS.UPDATED);
  },

  /**
   * Locate the GM-only master database JournalEntry.
   * @returns {JournalEntry|null}
   */
  getDatabaseJournal() {
    return game.journal?.find((j) => j.getFlag(MODULE_ID, FLAGS.IS_DATABASE) === true) ?? null;
  },

  /**
   * Ensure the GM-only master database JournalEntry exists (GM only).
   * @returns {Promise<JournalEntry>}
   */
  async ensureDatabaseJournal() {
    if (!game.user?.isGM) {
      throw new Error("Only the GM can initialize the Redcrown Bestiary database.");
    }

    let journal = this.getDatabaseJournal();
    if (journal) return journal;

    journal = await JournalEntry.create({
      name: DB_JOURNAL_NAME,
      ownership: {
        default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE
      },
      pages: [
        {
          name: "Database Info",
          type: "text",
          text: {
            content:
              "<p><strong>Redcrown Bestiary GM Database</strong></p>" +
              "<p>This hidden journal stores lightweight creature snapshots for the Redcrown Bestiary module. " +
              "Players have <em>None</em> ownership so unrevealed stats never sync to player clients. Do not delete.</p>"
          }
        }
      ],
      flags: {
        [MODULE_ID]: {
          [FLAGS.IS_DATABASE]: true,
          [FLAGS.ENTRIES]: {}
        }
      }
    });

    return journal;
  },

  /**
   * Read the raw GM master entry map (GM only).
   * @returns {Record<string, object>}
   */
  getMasterEntries() {
    if (!game.user?.isGM) return {};
    const journal = this.getDatabaseJournal();
    const raw = journal?.getFlag(MODULE_ID, FLAGS.ENTRIES);
    return raw && typeof raw === "object" ? foundry.utils.deepClone(raw) : {};
  },

  /**
   * Persist the full GM master map (using Foundry's `==` forced replacement operator)
   * and publish the sanitized player projection.
   *
   * @param {Record<string, object>} entriesMap
   */
  async _commitMasterEntries(entriesMap) {
    if (!game.user?.isGM) {
      ui.notifications.warn(game.i18n.localize("REDCROWN_BESTIARY.Notifications.GMOnly"));
      return;
    }

    const journal = await this.ensureDatabaseJournal();
    await journal.update({
      [`flags.${MODULE_ID}.==${FLAGS.ENTRIES}`]: entriesMap
    });

    const sanitized = buildPlayerProjection(entriesMap);
    await game.settings.set(MODULE_ID, SETTINGS.PLAYER_SNAPSHOT, {
      version: 1,
      updatedAt: Date.now(),
      entries: sanitized
    });

    Hooks.callAll(HOOKS.UPDATED);
  },

  /**
   * Return all entries appropriate for the requested view mode.
   * @param {"gm"|"player"} [viewMode]
   * @returns {Record<string, object>}
   */
  getEntries(viewMode = this.getViewMode()) {
    if (game.user?.isGM) {
      const master = this.getMasterEntries();
      return viewMode === "gm" ? master : buildPlayerProjection(master);
    }

    const snapshot = game.settings.get(MODULE_ID, SETTINGS.PLAYER_SNAPSHOT);
    return snapshot?.entries ? foundry.utils.deepClone(snapshot.entries) : {};
  },

  /**
   * Return a single entry by ID for the requested view mode.
   * @param {string} id
   * @param {"gm"|"player"} [viewMode]
   * @returns {object|null}
   */
  getEntry(id, viewMode = this.getViewMode()) {
    if (!id) return null;
    const entries = this.getEntries(viewMode);
    return entries[id] ?? null;
  },

  /**
   * Find an existing GM entry imported from a specific Actor UUID.
   * @param {string} actorUuid
   * @returns {object|null}
   */
  findBySourceUuid(actorUuid) {
    if (!actorUuid || !game.user?.isGM) return null;
    const master = this.getMasterEntries();
    return Object.values(master).find((e) => e.sourceActorUuid === actorUuid) ?? null;
  },

  /**
   * Import a PF2e NPC Actor into the Bestiary as a lightweight snapshot.
   * If an entry from the same Actor UUID already exists, returns it without duplicating.
   *
   * @param {Actor} actor
   * @returns {Promise<{ entry: object|null, created: boolean }>}
   */
  async importFromActor(actor) {
    if (!game.user?.isGM) {
      ui.notifications.warn(game.i18n.localize("REDCROWN_BESTIARY.Notifications.GMOnly"));
      return { entry: null, created: false };
    }

    if (!actor || actor.type !== "npc") {
      ui.notifications.warn(game.i18n.localize("REDCROWN_BESTIARY.Notifications.OnlyNPCs"));
      return { entry: null, created: false };
    }

    const existing = this.findBySourceUuid(actor.uuid);
    if (existing) {
      ui.notifications.info(
        game.i18n.format("REDCROWN_BESTIARY.Notifications.AlreadyExists", { name: existing.name })
      );
      return { entry: existing, created: false };
    }

    const snapshot = extractActorSnapshot(actor);
    const master = this.getMasterEntries();
    master[snapshot.id] = snapshot;

    await this._commitMasterEntries(master);
    ui.notifications.info(
      game.i18n.format("REDCROWN_BESTIARY.Notifications.Added", { name: snapshot.name })
    );

    return { entry: snapshot, created: true };
  },

  /**
   * Apply a partial update to an entry in the GM master database.
   * @param {string} id
   * @param {object} patch
   * @returns {Promise<object|null>}
   */
  async updateEntry(id, patch) {
    if (!game.user?.isGM) return null;
    const master = this.getMasterEntries();
    const existing = master[id];
    if (!existing) return null;

    const updated = foundry.utils.mergeObject(existing, patch, {
      inplace: false,
      recursive: true
    });
    updated.updatedAt = Date.now();
    master[id] = updated;

    await this._commitMasterEntries(master);
    return updated;
  },

  /**
   * Toggle a top-level visibility flag (discovered, nameRevealed, traitsRevealed, loreRevealed).
   * @param {string} id
   * @param {"discovered"|"nameRevealed"|"traitsRevealed"|"loreRevealed"} field
   */
  async toggleVisibility(id, field) {
    const master = this.getMasterEntries();
    const entry = master[id];
    if (!entry) return null;

    const current = Boolean(entry.visibility?.[field]);
    entry.visibility[field] = !current;
    entry.updatedAt = Date.now();

    await this._commitMasterEntries(master);
    return entry;
  },

  /**
   * Toggle lock/unlock state of Stat Block 1..8.
   * @param {string} id
   * @param {number|string} blockNum
   */
  async toggleBlock(id, blockNum) {
    const master = this.getMasterEntries();
    const entry = master[id];
    if (!entry) return null;

    const key = Number(blockNum);
    if (key < 1 || key > 8) return null;

    entry.visibility.blocks[key] = !Boolean(entry.visibility.blocks[key]);
    entry.updatedAt = Date.now();

    await this._commitMasterEntries(master);
    return entry;
  },

  /**
   * Apply a Recall Knowledge degree-of-success reveal in one atomic update.
   * @param {string} id
   * @param {object} payload
   * @param {Record<string, boolean>} [payload.visibility={}]
   * @param {number[]} [payload.blocks=[]]
   */
  async applyRevealOutcome(id, { visibility = {}, blocks = [] } = {}) {
    const master = this.getMasterEntries();
    const entry = master[id];
    if (!entry) return null;

    for (const [field, val] of Object.entries(visibility)) {
      if (val) entry.visibility[field] = true;
    }
    for (const blockNum of blocks) {
      const key = Number(blockNum);
      if (key >= 1 && key <= 8) {
        entry.visibility.blocks[key] = true;
      }
    }

    entry.updatedAt = Date.now();
    await this._commitMasterEntries(master);
    return entry;
  },

  /**
   * Reveal or lock all 8 stat blocks (plus identity when revealing all).
   * @param {string} id
   * @param {boolean} unlocked
   */
  async setAllBlocks(id, unlocked) {
    const master = this.getMasterEntries();
    const entry = master[id];
    if (!entry) return null;

    for (let i = 1; i <= 8; i++) {
      entry.visibility.blocks[i] = Boolean(unlocked);
    }
    if (unlocked) {
      entry.visibility.discovered = true;
      entry.visibility.nameRevealed = true;
      entry.visibility.traitsRevealed = true;
      entry.visibility.loreRevealed = true;
    }
    entry.updatedAt = Date.now();

    await this._commitMasterEntries(master);
    return entry;
  },

  /**
   * Toggle the `hidden` redaction flag on a sub-item inside Blocks 2, 7, or 8
   * (e.g., to hide a phase-2 ability or spoiler weakness even while the block is unlocked).
   *
   * @param {string} id - Bestiary entry ID
   * @param {number|string} blockNum - 2, 7, or 8
   * @param {string} collectionKey - e.g. "weaknesses", "skills", "strikes", "actions", "spellcasting"
   * @param {string} itemId - Sub-item ID
   * @param {string|null} [nestedSpellId=null] - Optional spell ID inside a spellcasting entry
   */
  async toggleSubItemHidden(id, blockNum, collectionKey, itemId, nestedSpellId = null) {
    const master = this.getMasterEntries();
    const entry = master[id];
    if (!entry) return null;

    const list = entry.blocks?.[Number(blockNum)]?.[collectionKey];
    if (!Array.isArray(list)) return null;

    const target = list.find((item) => item.id === itemId);
    if (!target) return null;

    if (nestedSpellId && Array.isArray(target.spells)) {
      const spell = target.spells.find((sp) => sp.id === nestedSpellId);
      if (!spell) return null;
      spell.hidden = !Boolean(spell.hidden);
    } else {
      target.hidden = !Boolean(target.hidden);
    }

    entry.updatedAt = Date.now();
    await this._commitMasterEntries(master);
    return entry;
  },

  /**
   * Update Current HP directly in Block 1 (useful during live combat tracking).
   * @param {string} id
   * @param {number} newValue
   */
  async updateCurrentHp(id, newValue) {
    const numeric = Number(newValue);
    if (!Number.isFinite(numeric)) return null;

    const master = this.getMasterEntries();
    const entry = master[id];
    if (!entry?.blocks?.[1]?.hp) return null;

    entry.blocks[1].hp.value = Math.max(0, Math.round(numeric));
    entry.updatedAt = Date.now();

    await this._commitMasterEntries(master);
    return entry;
  },

  /**
   * Re-sync mechanical stat blocks from the entry's original source PF2e Actor
   * while preserving visibility, unlock states, custom lore, and redactions.
   *
   * @param {string} id
   */
  async resyncEntry(id) {
    if (!game.user?.isGM) return null;
    const master = this.getMasterEntries();
    const existing = master[id];
    if (!existing) return null;

    let actor = null;
    if (existing.sourceActorUuid) {
      try {
        actor = await fromUuid(existing.sourceActorUuid);
      } catch {
        actor = null;
      }
    }

    if (!actor || actor.type !== "npc") {
      ui.notifications.warn(
        game.i18n.format("REDCROWN_BESTIARY.Notifications.SourceMissing", { name: existing.name })
      );
      return null;
    }

    const merged = mergeResyncedSnapshot(existing, actor);
    master[id] = merged;

    await this._commitMasterEntries(master);
    ui.notifications.info(
      game.i18n.format("REDCROWN_BESTIARY.Notifications.Resynced", { name: merged.name })
    );
    return merged;
  },

  /**
   * Permanently remove a creature entry from the Redcrown Bestiary.
   * @param {string} id
   */
  async deleteEntry(id) {
    if (!game.user?.isGM) return false;
    const master = this.getMasterEntries();
    const existing = master[id];
    if (!existing) return false;

    const name = existing.name;
    delete master[id];

    await this._commitMasterEntries(master);
    ui.notifications.info(
      game.i18n.format("REDCROWN_BESTIARY.Notifications.Deleted", { name })
    );
    return true;
  }
};