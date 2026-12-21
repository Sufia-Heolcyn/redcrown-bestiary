export const MODULE_ID = "redcrown-bestiary";
export const MODULE_TITLE = "Redcrown Bestiary";

export const TEMPLATES = {
  SHELL: `modules/${MODULE_ID}/templates/bestiary-shell.hbs`,
  CREATURE_LIST: `modules/${MODULE_ID}/templates/parts/creature-list.hbs`,
  CREATURE_CENTER: `modules/${MODULE_ID}/templates/parts/creature-center.hbs`,
  CREATURE_DETAILS: `modules/${MODULE_ID}/templates/parts/creature-details.hbs`,
  EMPTY_STATE: `modules/${MODULE_ID}/templates/parts/empty-state.hbs`,
  LORE_EDITOR: `modules/${MODULE_ID}/templates/dialogs/lore-editor.hbs`,
  RK_CONFIG: `modules/${MODULE_ID}/templates/dialogs/rk-config.hbs`,
  CHAT_RK_CARD: `modules/${MODULE_ID}/templates/chat/recall-knowledge-card.hbs`,
  REVEAL_DIALOG: `modules/${MODULE_ID}/templates/dialogs/reveal-dialog.hbs`
};

export const ASSETS = {
  EMBLEM: `modules/${MODULE_ID}/assets/icons/redcrown-emblem.png`,
  UNKNOWN_CREATURE: `modules/${MODULE_ID}/assets/icons/redcrown-emblem.png`
};

export const SETTINGS = {
  PLAYER_SNAPSHOT: "playerSnapshot",
  VIEW_MODE: "viewMode"
};

export const FLAGS = {
  IS_DATABASE: "isDatabase",
  ENTRIES: "entries",
  CHAT_RK: "recallKnowledgePrompt"
};

export const HOOKS = {
  UPDATED: "redcrownBestiaryUpdated"
};

/**
 * Standard DC by Level (Pathfinder GM Core, Chapter 1).
 * Used directly as base Recall Knowledge DC with NO rarity increase
 * and NO progressive DC increase on subsequent checks.
 */
export const DC_BY_LEVEL = Object.freeze({
  "-1": 13,
  0: 14,
  1: 15,
  2: 16,
  3: 18,
  4: 19,
  5: 20,
  6: 22,
  7: 23,
  8: 24,
  9: 26,
  10: 27,
  11: 28,
  12: 30,
  13: 31,
  14: 32,
  15: 34,
  16: 35,
  17: 36,
  18: 38,
  19: 39,
  20: 40,
  21: 42,
  22: 44,
  23: 46,
  24: 48,
  25: 50
});

/**
 * Maximum Base DC Caps by Creature Rarity (Identifying Threats rules).
 * Applied BEFORE Unspecific (-2) or Specific (-5) Lore reductions.
 */
export const RARITY_DC_CAPS = Object.freeze({
  common: 27,
  uncommon: 34,
  rare: 40,
  unique: null
});

/**
 * Lore DC adjustments applied AFTER the rarity cap.
 */
export const LORE_ADJUSTMENTS = Object.freeze({
  unspecific: -2,
  specific: -5
});

/**
 * Metadata for the 8 Identifying Threats stat blocks.
 */
export const STAT_BLOCKS = Object.freeze([
  { id: 1, key: "vitals", location: "center", labelKey: "REDCROWN_BESTIARY.Blocks.1.Title" },
  { id: 2, key: "iwr", location: "center", labelKey: "REDCROWN_BESTIARY.Blocks.2.Title" },
  { id: 3, key: "saves", location: "right", labelKey: "REDCROWN_BESTIARY.Blocks.3.Title" },
  { id: 4, key: "movement", location: "right", labelKey: "REDCROWN_BESTIARY.Blocks.4.Title" },
  { id: 5, key: "modifiers", location: "right", labelKey: "REDCROWN_BESTIARY.Blocks.5.Title" },
  { id: 6, key: "senses", location: "right", labelKey: "REDCROWN_BESTIARY.Blocks.6.Title" },
  { id: 7, key: "skills", location: "right", labelKey: "REDCROWN_BESTIARY.Blocks.7.Title" },
  { id: 8, key: "abilities", location: "right", labelKey: "REDCROWN_BESTIARY.Blocks.8.Title" }
]);

/**
 * Standard PF2e Recall Knowledge skills.
 */
export const RK_SKILLS = Object.freeze([
  "arcana",
  "crafting",
  "nature",
  "occultism",
  "religion",
  "society"
]);

export const SKILL_LABELS = Object.freeze({
  acrobatics: "Acrobatics",
  arcana: "Arcana",
  athletics: "Athletics",
  crafting: "Crafting",
  deception: "Deception",
  diplomacy: "Diplomacy",
  intimidation: "Intimidation",
  medicine: "Medicine",
  nature: "Nature",
  occultism: "Occultism",
  performance: "Performance",
  religion: "Religion",
  society: "Society",
  stealth: "Stealth",
  survival: "Survival",
  thievery: "Thievery"
});

/**
 * Fallback trait-to-Recall-Knowledge skill mapping for PF2e creatures.
 */
export const TRAIT_TO_RK_SKILLS = Object.freeze({
  aberration: ["occultism"],
  alchemical: ["crafting"],
  animal: ["nature"],
  arcane: ["arcana"],
  astral: ["occultism"],
  beast: ["arcana", "nature"],
  celestial: ["religion"],
  construct: ["arcana", "crafting"],
  divine: ["religion"],
  dragon: ["arcana"],
  dream: ["occultism"],
  elemental: ["arcana", "nature"],
  ethereal: ["occultism"],
  fey: ["nature"],
  fiend: ["religion"],
  fungus: ["nature"],
  giant: ["society"],
  humanoid: ["society"],
  leshy: ["nature"],
  monitor: ["religion"],
  occult: ["occultism"],
  ooze: ["occultism"],
  petitioner: ["religion"],
  plant: ["nature"],
  primal: ["nature"],
  shade: ["religion"],
  spirit: ["occultism"],
  time: ["occultism"],
  undead: ["religion"]
});

/**
 * Canonical PF2e primary creature type traits used to group Bestiary accordions.
 */
export const CREATURE_CATEGORY_TRAITS = Object.freeze([
  "aberration",
  "animal",
  "astral",
  "beast",
  "celestial",
  "construct",
  "dragon",
  "elemental",
  "ethereal",
  "fey",
  "fiend",
  "fungus",
  "giant",
  "humanoid",
  "monitor",
  "ooze",
  "plant",
  "shade",
  "spirit",
  "undead"
]);

export const RARITY_LABELS = Object.freeze({
  common: "Common",
  uncommon: "Uncommon",
  rare: "Rare",
  unique: "Unique"
});

export const SIZE_LABELS = Object.freeze({
  tiny: "Tiny",
  sm: "Small",
  med: "Medium",
  lg: "Large",
  huge: "Huge",
  grg: "Gargantuan"
});