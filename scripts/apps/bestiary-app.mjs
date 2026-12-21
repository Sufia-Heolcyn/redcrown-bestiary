import {
  ASSETS,
  MODULE_ID,
  RARITY_LABELS,
  SIZE_LABELS,
  SKILL_LABELS,
  TEMPLATES
} from "../constants.mjs";
import { BestiaryStore } from "../data/store.mjs";
import {
  calculateRecallKnowledgeDCs,
  postRecallKnowledgeCard
} from "../rules/recall-knowledge.mjs";
import { LoreEditorApp } from "./lore-editor-app.mjs";
import { RKConfigApp } from "./rk-config-app.mjs";
import { RevealDialogApp } from "./reveal-dialog-app.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Format an integer modifier with an explicit leading "+" or "-".
 * @param {number} value
 * @returns {string}
 */
function formatSigned(value) {
  const n = Number(value ?? 0);
  return n >= 0 ? `+${n}` : `${n}`;
}

/**
 * Count how many of the 8 Stat Blocks are unlocked on an entry.
 * @param {object} entry
 * @returns {number}
 */
function countUnlockedBlocks(entry) {
  const blocks = entry?.visibility?.blocks ?? {};
  let count = 0;
  for (let i = 1; i <= 8; i++) {
    if (blocks[i]) count++;
  }
  return count;
}

/**
 * Main Redcrown Bestiary ApplicationV2 window.
 * Supports GM View, Player Preview (GM toggle), and strictly sanitized Player View.
 */
export class RedcrownBestiaryApp extends HandlebarsApplicationMixin(ApplicationV2) {
  /** @type {RedcrownBestiaryApp|null} */
  static #instance = null;

  /**
   * Open or bring to front the singleton Redcrown Bestiary window.
   * @param {string|null} [selectEntryId=null]
   * @returns {RedcrownBestiaryApp}
   */
  static open(selectEntryId = null) {
    if (!this.#instance) {
      this.#instance = new this();
    }
    if (selectEntryId) {
      this.#instance.selectedId = selectEntryId;
    }
    this.#instance.render({ force: true });
    this.#instance.bringToFront?.();
    return this.#instance;
  }

  /**
   * Re-render the active Bestiary window if currently open.
   */
  static refreshIfOpen() {
    if (this.#instance?.rendered) {
      this.#instance.render();
    }
  }

  constructor(options = {}) {
    super(options);
    this.selectedId = null;
    this.activeTab = "stats";            // "stats" | "lore"
    this.searchQuery = "";
    this.discoveryFilter = "all";        // "all" | "discovered" | "hidden" (GM only)
    this.collapsedCategories = new Set();

    // Preserved UI state across re-renders
    this._scrollPositions = { list: 0, center: 0, right: 0 };
    this._searchFocusState = null;
  }

  static DEFAULT_OPTIONS = {
    id: `${MODULE_ID}-app`,
    classes: ["redcrown-bestiary"],
    tag: "div",
    position: {
      width: 1140,
      height: 760
    },
    window: {
      title: "REDCROWN_BESTIARY.Title",
      icon: "fa-solid fa-book-skull",
      resizable: true
    },
    actions: {
      toggleViewMode: RedcrownBestiaryApp.#onToggleViewMode,
      setDiscoveryFilter: RedcrownBestiaryApp.#onSetDiscoveryFilter,
      toggleCategory: RedcrownBestiaryApp.#onToggleCategory,
      selectCreature: RedcrownBestiaryApp.#onSelectCreature,
      switchTab: RedcrownBestiaryApp.#onSwitchTab,
      toggleVisibility: RedcrownBestiaryApp.#onToggleVisibility,
      toggleBlock: RedcrownBestiaryApp.#onToggleBlock,
      toggleSubItem: RedcrownBestiaryApp.#onToggleSubItem,
      revealAllBlocks: RedcrownBestiaryApp.#onRevealAllBlocks,
      lockAllBlocks: RedcrownBestiaryApp.#onLockAllBlocks,
      sendRKPrompt: RedcrownBestiaryApp.#onSendRKPrompt,
      openRevealDialog: RedcrownBestiaryApp.#onOpenRevealDialog,
      openLoreEditor: RedcrownBestiaryApp.#onOpenLoreEditor,
      openRKConfig: RedcrownBestiaryApp.#onOpenRKConfig,
      resyncCreature: RedcrownBestiaryApp.#onResyncCreature,
      deleteCreature: RedcrownBestiaryApp.#onDeleteCreature,
      openSourceActor: RedcrownBestiaryApp.#onOpenSourceActor
    }
  };

  static PARTS = {
    shell: {
      template: TEMPLATES.SHELL
    }
  };

  /**
   * Capture scroll offsets and search cursor before DOM replacement.
   */
  async _preRender(context, options) {
    await super._preRender?.(context, options);
    if (!this.element) return;

    const listEl = this.element.querySelector(".rcb-list-scroll");
    const centerEl = this.element.querySelector(".rcb-col-center");
    const rightEl = this.element.querySelector(".rcb-right-scroll");
    if (listEl) this._scrollPositions.list = listEl.scrollTop;
    if (centerEl) this._scrollPositions.center = centerEl.scrollTop;
    if (rightEl) this._scrollPositions.right = rightEl.scrollTop;

    const searchInput = this.element.querySelector(".rcb-search-input");
    if (searchInput && document.activeElement === searchInput) {
      this._searchFocusState = {
        start: searchInput.selectionStart ?? searchInput.value.length,
        end: searchInput.selectionEnd ?? searchInput.value.length
      };
    } else {
      this._searchFocusState = null;
    }
  }

  /**
   * Prepare complete view-model context for all 3 columns.
   */
  async _prepareContext() {
    const isGM = Boolean(game.user?.isGM);
    const viewMode = BestiaryStore.getViewMode();
    const isGMView = isGM && viewMode === "gm";
    const isPlayerPreview = isGM && viewMode === "player";

    const entriesMap = BestiaryStore.getEntries(viewMode);
    const allEntries = Object.values(entriesMap);
    const hasAnyEntries = allEntries.length > 0;

    // Filter entries for Left Column
    const query = this.searchQuery.trim().toLowerCase();
    const filtered = allEntries.filter((entry) => {
      if (isGMView) {
        if (this.discoveryFilter === "discovered" && !entry.visibility?.discovered) return false;
        if (this.discoveryFilter === "hidden" && entry.visibility?.discovered) return false;
      }

      if (!query) return true;
      const haystack = [
        entry.name,
        isGMView ? entry.maskedName : "",
        entry.category,
        ...(entry.traits ?? [])
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });

    // Ensure selectedId points to a valid entry in the active view
    if (this.selectedId && !entriesMap[this.selectedId]) {
      this.selectedId = null;
    }
    if (!this.selectedId && filtered.length > 0) {
      this.selectedId = filtered[0].id;
    }

    // Group filtered entries by Category Accordion
    const categoryMap = new Map();
    for (const entry of filtered) {
      const catName = entry.category || game.i18n.localize("REDCROWN_BESTIARY.Identity.Uncategorized");
      if (!categoryMap.has(catName)) {
        categoryMap.set(catName, []);
      }
      categoryMap.get(catName).push(entry);
    }

    const categories = Array.from(categoryMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([catName, list]) => {
        const key = catName.toLowerCase();
        const sortedEntries = list
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((entry) => ({
            id: entry.id,
            displayName: entry.name,
            aliasHint: isGMView && !entry.visibility?.nameRevealed
              ? entry.maskedName
              : null,
            img: entry.img || ASSETS.UNKNOWN_CREATURE,
            selected: entry.id === this.selectedId,
            discovered: Boolean(entry.visibility?.discovered),
            unlockedCount: countUnlockedBlocks(entry),
            totalBlocks: 8
          }));

        return {
          name: catName,
          key,
          collapsed: this.collapsedCategories.has(key),
          count: sortedEntries.length,
          entries: sortedEntries
        };
      });

    // Build selected creature detailed view-model
    const rawSelected = this.selectedId ? entriesMap[this.selectedId] : null;
    const selected = rawSelected
      ? await this._prepareSelectedCreature(rawSelected, isGMView)
      : null;

    return {
      isGM,
      viewMode,
      isGMView,
      isPlayerPreview,
      emblemImg: ASSETS.EMBLEM,
      searchQuery: this.searchQuery,
      discoveryFilter: this.discoveryFilter,
      activeTab: this.activeTab,
      hasAnyEntries,
      hasFilteredEntries: filtered.length > 0,
      categories,
      selected
    };
  }

  /**
   * Build the structured view-model for the currently selected creature across
   * the Middle Column (Identity, Portrait, Blocks 1–2, RK & Reveals Bars) and Right Column (Blocks 3–8 & Lore).
   *
   * @param {object} entry
   * @param {boolean} isGMView
   */
  async _prepareSelectedCreature(entry, isGMView) {
    const TextEditorImpl = foundry.applications.ux.TextEditor.implementation;
    const vis = entry.visibility ?? {};
    const unlocked = vis.blocks ?? {};

    // Recall Knowledge data (GM View only)
    let rk = null;
    if (isGMView) {
      const dcs = calculateRecallKnowledgeDCs({
        level: entry.level,
        rarity: entry.rarity,
        customBaseDC: entry.recallKnowledge?.customBaseDC ?? null
      });
      const skills = (entry.recallKnowledge?.skills ?? ["society"]).map((slug) => ({
        slug,
        label: SKILL_LABELS[slug] ?? slug.charAt(0).toUpperCase() + slug.slice(1)
      }));
      rk = {
        dcs,
        rarityLabel: RARITY_LABELS[dcs.rarity] ?? dcs.rarity,
        skills,
        unspecificLores: entry.recallKnowledge?.unspecificLores ?? [],
        specificLores: entry.recallKnowledge?.specificLores ?? []
      };
    }

    // Block 1: Armor & Vitals
    const rawB1 = entry.blocks?.[1] ?? null;
    const hpVal = Number(rawB1?.hp?.value ?? 0);
    const hpMax = Number(rawB1?.hp?.max ?? 0);
    const hpPct = hpMax > 0 ? Math.max(0, Math.min(100, Math.round((hpVal / hpMax) * 100))) : 0;
    const block1 = {
      unlocked: Boolean(unlocked[1]),
      showContent: isGMView || Boolean(unlocked[1]),
      ac: rawB1?.ac ?? { value: 10, details: "" },
      hp: {
        value: hpVal,
        max: hpMax,
        temp: Number(rawB1?.hp?.temp ?? 0),
        details: rawB1?.hp?.details ?? "",
        pct: hpPct
      }
    };

    // Block 2: Weakness & Resistance
    const rawB2 = entry.blocks?.[2] ?? { immunities: [], weaknesses: [], resistances: [] };
    const formatIWRList = (list = []) =>
      list.map((item) => ({
        ...item,
        exceptionsText: item.exceptions?.length ? item.exceptions.join(", ") : "",
        doubleVsText: item.doubleVs?.length ? item.doubleVs.join(", ") : ""
      }));

    const immunities = formatIWRList(rawB2.immunities);
    const weaknesses = formatIWRList(rawB2.weaknesses);
    const resistances = formatIWRList(rawB2.resistances);
    const block2 = {
      unlocked: Boolean(unlocked[2]),
      showContent: isGMView || Boolean(unlocked[2]),
      hasAny: immunities.length > 0 || weaknesses.length > 0 || resistances.length > 0,
      immunities,
      weaknesses,
      resistances
    };

    // Block 3: Saving Throws
    const rawB3 = entry.blocks?.[3] ?? null;
    const block3 = {
      unlocked: Boolean(unlocked[3]),
      showContent: isGMView || Boolean(unlocked[3]),
      fort: {
        signed: formatSigned(rawB3?.fortitude?.value ?? 0),
        detail: rawB3?.fortitude?.detail ?? ""
      },
      ref: {
        signed: formatSigned(rawB3?.reflex?.value ?? 0),
        detail: rawB3?.reflex?.detail ?? ""
      },
      will: {
        signed: formatSigned(rawB3?.will?.value ?? 0),
        detail: rawB3?.will?.detail ?? ""
      },
      allSavesDetail: rawB3?.allSavesDetail ?? ""
    };

    // Block 4: Movement
    const rawB4 = entry.blocks?.[4] ?? { land: 0, other: [], details: "" };
    const block4 = {
      unlocked: Boolean(unlocked[4]),
      showContent: isGMView || Boolean(unlocked[4]),
      land: Number(rawB4.land ?? 0),
      other: rawB4.other ?? [],
      details: rawB4.details ?? "",
      hasAny: Number(rawB4.land ?? 0) > 0 || (rawB4.other?.length ?? 0) > 0 || Boolean(rawB4.details)
    };

    // Block 5: Ability Modifiers
    const rawB5 = entry.blocks?.[5] ?? { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 };
    const block5 = {
      unlocked: Boolean(unlocked[5]),
      showContent: isGMView || Boolean(unlocked[5]),
      abilities: [
        { key: "STR", signed: formatSigned(rawB5.str) },
        { key: "DEX", signed: formatSigned(rawB5.dex) },
        { key: "CON", signed: formatSigned(rawB5.con) },
        { key: "INT", signed: formatSigned(rawB5.int) },
        { key: "WIS", signed: formatSigned(rawB5.wis) },
        { key: "CHA", signed: formatSigned(rawB5.cha) }
      ]
    };

    // Block 6: Perception & Senses
    const rawB6 = entry.blocks?.[6] ?? { perception: 0, senses: [], details: "" };
    const block6 = {
      unlocked: Boolean(unlocked[6]),
      showContent: isGMView || Boolean(unlocked[6]),
      perceptionSigned: formatSigned(rawB6.perception ?? 0),
      senses: rawB6.senses ?? [],
      details: rawB6.details ?? ""
    };

    // Block 7: Skills
    const rawB7 = entry.blocks?.[7] ?? { skills: [] };
    const block7 = {
      unlocked: Boolean(unlocked[7]),
      showContent: isGMView || Boolean(unlocked[7]),
      skills: (rawB7.skills ?? []).map((sk) => ({
        ...sk,
        signed: formatSigned(sk.value),
        specialText: sk.special?.length ? sk.special.join("; ") : ""
      }))
    };

    // Block 8: Abilities (Strikes, Actions, Reactions, Passives, Spellcasting)
    const rawB8 = entry.blocks?.[8] ?? {
      strikes: [],
      actions: [],
      reactions: [],
      passives: [],
      spellcasting: []
    };

    const showB8 = isGMView || Boolean(unlocked[8]);
    const enrichAbilityList = async (list = []) => {
      if (!showB8) return [];
      const results = [];
      for (const item of list) {
        const enrichedDesc = item.description
          ? await TextEditorImpl.enrichHTML(item.description, { async: true, secrets: isGMView })
          : "";
        results.push({
          ...item,
          traitsText: item.traits?.length ? item.traits.join(", ") : "",
          enrichedDesc
        });
      }
      return results;
    };

    const strikes = showB8
      ? (rawB8.strikes ?? []).map((st) => ({
          ...st,
          signedBonus: formatSigned(st.bonus),
          traitsText: st.traits?.length ? st.traits.join(", ") : "",
          effectsText: st.effects?.length ? st.effects.join(", ") : ""
        }))
      : [];

    const [actions, reactions, passives] = await Promise.all([
      enrichAbilityList(rawB8.actions),
      enrichAbilityList(rawB8.reactions),
      enrichAbilityList(rawB8.passives)
    ]);

    const spellcasting = showB8
      ? (rawB8.spellcasting ?? []).map((sc) => ({
          ...sc,
          attackSigned: formatSigned(sc.attack ?? 0),
          spells: (sc.spells ?? []).map((sp) => ({
            ...sp,
            rankLabel: sp.isCantrip
              ? game.i18n.localize("REDCROWN_BESTIARY.Stats.Cantrips")
              : game.i18n.format("REDCROWN_BESTIARY.Stats.Rank", { rank: sp.rank })
          }))
        }))
      : [];

    const block8 = {
      unlocked: Boolean(unlocked[8]),
      showContent: showB8,
      hasAny:
        strikes.length > 0 ||
        actions.length > 0 ||
        reactions.length > 0 ||
        passives.length > 0 ||
        spellcasting.length > 0,
      strikes,
      actions,
      reactions,
      passives,
      spellcasting
    };

    // Lore Tab
    const showLore = isGMView || Boolean(vis.loreRevealed);
    const generalRaw = showLore ? (entry.lore?.general ?? "") : "";
    const gmNotesRaw = isGMView ? (entry.lore?.gmNotes ?? "") : "";

    const [generalHtml, gmNotesHtml] = await Promise.all([
      generalRaw ? TextEditorImpl.enrichHTML(generalRaw, { async: true, secrets: isGMView }) : "",
      gmNotesRaw ? TextEditorImpl.enrichHTML(gmNotesRaw, { async: true, secrets: true }) : ""
    ]);

    const epigraph = showLore ? (entry.lore?.epigraph ?? "") : "";
    const epigraphAuthor = showLore ? (entry.lore?.epigraphAuthor ?? "") : "";

    const showTraits = isGMView || Boolean(vis.traitsRevealed);

    return {
      id: entry.id,
      name: entry.name,
      maskedName: entry.maskedName ?? "",
      category: entry.category ?? "",
      img: entry.img || ASSETS.UNKNOWN_CREATURE,
      level: showTraits ? entry.level : null,
      hasLevel: showTraits && entry.level !== null && entry.level !== undefined,
      rarity: showTraits ? entry.rarity : null,
      rarityLabel: showTraits && entry.rarity ? (RARITY_LABELS[entry.rarity] ?? entry.rarity) : null,
      sizeLabel: showTraits && entry.size ? (SIZE_LABELS[entry.size] ?? entry.size) : null,
      traits: showTraits ? (entry.traits ?? []) : [],
      visibility: vis,
      unlockedCount: countUnlockedBlocks(entry),
      hasSourceActor: Boolean(entry.sourceActorUuid),
      rk,
      blocks: {
        1: block1,
        2: block2,
        3: block3,
        4: block4,
        5: block5,
        6: block6,
        7: block7,
        8: block8
      },
      lore: {
        revealed: Boolean(vis.loreRevealed),
        showContent: showLore,
        epigraph,
        epigraphAuthor,
        generalHtml,
        gmNotesHtml,
        hasGeneralContent: Boolean(epigraph || generalHtml),
        hasGMNotes: Boolean(gmNotesHtml)
      }
    };
  }

  /**
   * Bind non-click listeners (search input, Current HP inline input, drag-and-drop)
   * and restore preserved scroll / focus states.
   */
  _onRender(context, options) {
    super._onRender?.(context, options);
    const root = this.element;
    if (!root) return;

    // Restore scroll offsets
    const listEl = root.querySelector(".rcb-list-scroll");
    const centerEl = root.querySelector(".rcb-col-center");
    const rightEl = root.querySelector(".rcb-right-scroll");
    if (listEl) listEl.scrollTop = this._scrollPositions.list;
    if (centerEl) centerEl.scrollTop = this._scrollPositions.center;
    if (rightEl) rightEl.scrollTop = this._scrollPositions.right;

    // Search input live filtering
    const searchInput = root.querySelector(".rcb-search-input");
    if (searchInput) {
      if (this._searchFocusState) {
        searchInput.focus();
        searchInput.setSelectionRange(this._searchFocusState.start, this._searchFocusState.end);
      }
      searchInput.addEventListener("input", (event) => {
        this.searchQuery = event.currentTarget.value;
        this.render();
      });
    }

    // Inline Current HP editing (GM View only)
    const hpInput = root.querySelector(".rcb-hp-input");
    if (hpInput && context.isGMView) {
      hpInput.addEventListener("change", async (event) => {
        const entryId = event.currentTarget.dataset.entryId;
        const val = event.currentTarget.value;
        await BestiaryStore.updateCurrentHp(entryId, val);
      });
    }

    // Drag & Drop Actor Import (GM only)
    if (context.isGM) {
      root.addEventListener("dragover", (event) => {
        event.preventDefault();
        root.classList.add("rcb-dragover");
      });

      root.addEventListener("dragleave", (event) => {
        if (!root.contains(event.relatedTarget)) {
          root.classList.remove("rcb-dragover");
        }
      });

      root.addEventListener("drop", async (event) => {
        event.preventDefault();
        root.classList.remove("rcb-dragover");
        await this._handleActorDrop(event);
      });
    }
  }

  /**
   * Handle dropping a PF2e NPC Actor onto the Bestiary window.
   * @param {DragEvent} event
   */
  async _handleActorDrop(event) {
    if (!game.user.isGM) return;

    const TextEditorImpl = foundry.applications.ux.TextEditor.implementation;
    const data = TextEditorImpl.getDragEventData(event);
    if (!data || data.type !== "Actor") return;

    let actor = null;
    try {
      if (typeof Actor.implementation?.fromDropData === "function") {
        actor = await Actor.implementation.fromDropData(data);
      } else if (data.uuid) {
        actor = await fromUuid(data.uuid);
      }
    } catch (err) {
      console.error(`${MODULE_ID} | Failed to resolve dropped Actor:`, err);
      return;
    }

    if (!actor) return;

    const { entry } = await BestiaryStore.importFromActor(actor);
    if (entry) {
      this.selectedId = entry.id;
      this.render();
    }
  }

  /* -------------------------------------------- */
  /*  Declarative ApplicationV2 Action Handlers   */
  /* -------------------------------------------- */

  static async #onToggleViewMode(_event, target) {
    if (!game.user.isGM) return;
    const desired = target.dataset.mode || (BestiaryStore.getViewMode() === "gm" ? "player" : "gm");
    await BestiaryStore.setViewMode(desired);
  }

  static #onSetDiscoveryFilter(_event, target) {
    const filter = target.dataset.filter;
    if (filter && ["all", "discovered", "hidden"].includes(filter)) {
      this.discoveryFilter = filter;
      this.render();
    }
  }

  static #onToggleCategory(_event, target) {
    const key = target.dataset.categoryKey;
    if (!key) return;
    if (this.collapsedCategories.has(key)) {
      this.collapsedCategories.delete(key);
    } else {
      this.collapsedCategories.add(key);
    }
    this.render();
  }

  static #onSelectCreature(_event, target) {
    const entryId = target.dataset.entryId;
    if (!entryId) return;
    this.selectedId = entryId;
    this._scrollPositions.center = 0;
    this._scrollPositions.right = 0;
    this.render();
  }

  static #onSwitchTab(_event, target) {
    const tab = target.dataset.tab;
    if (tab === "stats" || tab === "lore") {
      this.activeTab = tab;
      this._scrollPositions.right = 0;
      this.render();
    }
  }

  static async #onToggleVisibility(event, target) {
    event.stopPropagation();
    if (!game.user.isGM) return;
    const entryId = target.dataset.entryId || this.selectedId;
    const field = target.dataset.field;
    if (!entryId || !field) return;
    await BestiaryStore.toggleVisibility(entryId, field);
  }

  static async #onToggleBlock(_event, target) {
    if (!game.user.isGM) return;
    const entryId = target.dataset.entryId || this.selectedId;
    const blockNum = target.dataset.block;
    if (!entryId || !blockNum) return;
    await BestiaryStore.toggleBlock(entryId, blockNum);
  }

  static async #onToggleSubItem(event, target) {
    event.stopPropagation();
    if (!game.user.isGM) return;
    const entryId = target.dataset.entryId || this.selectedId;
    const blockNum = target.dataset.block;
    const collection = target.dataset.collection;
    const itemId = target.dataset.itemId;
    const spellId = target.dataset.spellId || null;
    if (!entryId || !blockNum || !collection || !itemId) return;
    await BestiaryStore.toggleSubItemHidden(entryId, blockNum, collection, itemId, spellId);
  }

  static async #onRevealAllBlocks(_event, target) {
    if (!game.user.isGM) return;
    const entryId = target.dataset.entryId || this.selectedId;
    if (!entryId) return;
    await BestiaryStore.setAllBlocks(entryId, true);
  }

  static async #onLockAllBlocks(_event, target) {
    if (!game.user.isGM) return;
    const entryId = target.dataset.entryId || this.selectedId;
    if (!entryId) return;
    await BestiaryStore.setAllBlocks(entryId, false);
  }

  static async #onSendRKPrompt(_event, target) {
    if (!game.user.isGM) return;
    const entryId = target.dataset.entryId || this.selectedId;
    const skillFilter = target.dataset.skill || null;
    const entry = BestiaryStore.getEntry(entryId, "gm");
    if (!entry) return;
    await postRecallKnowledgeCard(entry, { skillFilter });
  }

  static #onOpenRevealDialog(_event, target) {
    if (!game.user.isGM) return;
    const entryId = target.dataset.entryId || this.selectedId;
    const outcome = target.dataset.outcome;
    if (!entryId || !outcome) return;
    new RevealDialogApp({ entryId, outcome }).render({ force: true });
  }

  static #onOpenLoreEditor(_event, target) {
    if (!game.user.isGM) return;
    const entryId = target.dataset.entryId || this.selectedId;
    if (!entryId) return;
    new LoreEditorApp({ entryId }).render({ force: true });
  }

  static #onOpenRKConfig(_event, target) {
    if (!game.user.isGM) return;
    const entryId = target.dataset.entryId || this.selectedId;
    if (!entryId) return;
    new RKConfigApp({ entryId }).render({ force: true });
  }

  static async #onResyncCreature(_event, target) {
    if (!game.user.isGM) return;
    const entryId = target.dataset.entryId || this.selectedId;
    if (!entryId) return;
    await BestiaryStore.resyncEntry(entryId);
  }

  static async #onDeleteCreature(_event, target) {
    if (!game.user.isGM) return;
    const entryId = target.dataset.entryId || this.selectedId;
    const entry = BestiaryStore.getEntry(entryId, "gm");
    if (!entry) return;

    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: {
        title: game.i18n.localize("REDCROWN_BESTIARY.Actions.DeleteConfirmTitle")
      },
      content: `<p>${game.i18n.format("REDCROWN_BESTIARY.Actions.DeleteConfirmBody", {
        name: foundry.utils.escapeHTML(entry.name)
      })}</p>`,
      yes: {
        label: game.i18n.localize("REDCROWN_BESTIARY.Actions.Delete"),
        icon: "fa-solid fa-trash"
      },
      no: {
        label: game.i18n.localize("REDCROWN_BESTIARY.Actions.Cancel")
      },
      rejectClose: false
    });

    if (!confirmed) return;

    if (this.selectedId === entryId) {
      this.selectedId = null;
    }
    await BestiaryStore.deleteEntry(entryId);
  }

  static async #onOpenSourceActor(_event, target) {
    if (!game.user.isGM) return;
    const entryId = target.dataset.entryId || this.selectedId;
    const entry = BestiaryStore.getEntry(entryId, "gm");
    if (!entry?.sourceActorUuid) return;

    try {
      const actor = await fromUuid(entry.sourceActorUuid);
      if (actor?.sheet) {
        actor.sheet.render(true);
      } else {
        ui.notifications.warn(
          game.i18n.format("REDCROWN_BESTIARY.Notifications.SourceMissing", { name: entry.name })
        );
      }
    } catch {
      ui.notifications.warn(
        game.i18n.format("REDCROWN_BESTIARY.Notifications.SourceMissing", { name: entry.name })
      );
    }
  }
}