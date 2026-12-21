import {
  MODULE_ID,
  RARITY_LABELS,
  RK_SKILLS,
  SKILL_LABELS,
  TEMPLATES
} from "../constants.mjs";
import { BestiaryStore } from "../data/store.mjs";
import { calculateRecallKnowledgeDCs } from "../rules/recall-knowledge.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * ApplicationV2 dialog allowing the GM to configure a creature's
 * unrevealed alias, category, applicable Recall Knowledge skills, suggested Lores, and DC override.
 */
export class RKConfigApp extends HandlebarsApplicationMixin(ApplicationV2) {
  /**
   * @param {object} options
   * @param {string} options.entryId
   */
  constructor(options = {}) {
    super(options);
    this.entryId = options.entryId;
  }

  static DEFAULT_OPTIONS = {
    id: `${MODULE_ID}-rk-config`,
    classes: ["redcrown-bestiary", "redcrown-dialog", "redcrown-rk-config"],
    tag: "form",
    position: {
      width: 520,
      height: "auto"
    },
    window: {
      icon: "fa-solid fa-sliders",
      resizable: false
    },
    form: {
      handler: RKConfigApp.#onSubmit,
      submitOnChange: false,
      closeOnSubmit: true
    },
    actions: {
      cancel: RKConfigApp.#onCancel
    }
  };

  static PARTS = {
    form: {
      template: TEMPLATES.RK_CONFIG
    }
  };

  get title() {
    const entry = BestiaryStore.getEntry(this.entryId, "gm");
    return game.i18n.format("REDCROWN_BESTIARY.RecallKnowledge.ConfigTitle", {
      name: entry?.name ?? ""
    });
  }

  async _prepareContext() {
    const entry = BestiaryStore.getEntry(this.entryId, "gm");
    if (!entry) return { missing: true };

    const activeSkills = new Set(entry.recallKnowledge?.skills ?? []);
    const skillOptions = RK_SKILLS.map((slug) => ({
      slug,
      label: SKILL_LABELS[slug] ?? slug,
      checked: activeSkills.has(slug)
    }));

    const autoDCs = calculateRecallKnowledgeDCs({
      level: entry.level,
      rarity: entry.rarity,
      customBaseDC: null
    });

    const currentDCs = calculateRecallKnowledgeDCs({
      level: entry.level,
      rarity: entry.rarity,
      customBaseDC: entry.recallKnowledge?.customBaseDC ?? null
    });

    return {
      missing: false,
      entryId: entry.id,
      name: entry.name,
      level: entry.level,
      rarityLabel: RARITY_LABELS[entry.rarity] ?? entry.rarity,
      maskedName: entry.maskedName ?? "",
      category: entry.category ?? "Uncategorized",
      skillOptions,
      unspecificLoresText: (entry.recallKnowledge?.unspecificLores ?? []).join(", "),
      specificLoresText: (entry.recallKnowledge?.specificLores ?? []).join(", "),
      customBaseDC: entry.recallKnowledge?.customBaseDC ?? "",
      autoDCs,
      currentDCs
    };
  }

  static async #onSubmit(_event, form, formData) {
    if (!game.user.isGM) return;
    const data = formData.object;

    // Collect checked skills directly from form checkboxes
    const checkedSkills = Array.from(
      form.querySelectorAll('input[name="rkSkill"]:checked')
    ).map((el) => el.value);

    const parseCommaList = (raw) =>
      String(raw ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

    const rawCustomDC = String(data.customBaseDC ?? "").trim();
    const customBaseDC = rawCustomDC !== "" && Number.isFinite(Number(rawCustomDC))
      ? Math.round(Number(rawCustomDC))
      : null;

    await BestiaryStore.updateEntry(this.entryId, {
      maskedName: String(data.maskedName ?? "").trim() ||
        game.i18n.localize("REDCROWN_BESTIARY.Identity.UnknownCreature"),
      category: String(data.category ?? "").trim() || "Uncategorized",
      recallKnowledge: {
        skills: checkedSkills.length > 0 ? checkedSkills : ["society"],
        unspecificLores: parseCommaList(data.unspecificLores),
        specificLores: parseCommaList(data.specificLores),
        customBaseDC
      }
    });
  }

  static #onCancel() {
    this.close();
  }
}