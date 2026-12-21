import { MODULE_ID, STAT_BLOCKS, TEMPLATES } from "../constants.mjs";
import { BestiaryStore } from "../data/store.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const OUTCOME_CONFIG = Object.freeze({
  criticalSuccess: {
    key: "criticalSuccess",
    cssClass: "crit-success",
    icon: "fa-solid fa-crown",
    titleKey: "REDCROWN_BESTIARY.RecallKnowledge.CritSuccess",
    summaryKey: "REDCROWN_BESTIARY.RecallKnowledge.CritSuccessDesc",
    maxBlocks: 2,
    autoReveals: [
      { field: "discovered", labelKey: "REDCROWN_BESTIARY.Reveals.ItemVisible" },
      { field: "nameRevealed", labelKey: "REDCROWN_BESTIARY.Reveals.ItemTrueName" },
      { field: "traitsRevealed", labelKey: "REDCROWN_BESTIARY.Reveals.ItemTraits" },
      { field: "loreRevealed", labelKey: "REDCROWN_BESTIARY.Reveals.ItemLore" }
    ]
  },
  success: {
    key: "success",
    cssClass: "success",
    icon: "fa-solid fa-check",
    titleKey: "REDCROWN_BESTIARY.RecallKnowledge.Success",
    summaryKey: "REDCROWN_BESTIARY.RecallKnowledge.SuccessDesc",
    maxBlocks: 1,
    autoReveals: [
      { field: "discovered", labelKey: "REDCROWN_BESTIARY.Reveals.ItemVisible" },
      { field: "nameRevealed", labelKey: "REDCROWN_BESTIARY.Reveals.ItemName" },
      { field: "traitsRevealed", labelKey: "REDCROWN_BESTIARY.Reveals.ItemTraits" },
      { field: "loreRevealed", labelKey: "REDCROWN_BESTIARY.Reveals.ItemLore" }
    ]
  },
  failure: {
    key: "failure",
    cssClass: "failure",
    icon: "fa-solid fa-minus",
    titleKey: "REDCROWN_BESTIARY.RecallKnowledge.Failure",
    summaryKey: "REDCROWN_BESTIARY.RecallKnowledge.FailureDesc",
    maxBlocks: 0,
    autoReveals: [
      { field: "discovered", labelKey: "REDCROWN_BESTIARY.Reveals.ItemVisible" },
      { field: "nameRevealed", labelKey: "REDCROWN_BESTIARY.Reveals.ItemName" }
    ]
  },
  criticalFailure: {
    key: "criticalFailure",
    cssClass: "crit-failure",
    icon: "fa-solid fa-xmark",
    titleKey: "REDCROWN_BESTIARY.RecallKnowledge.CritFailure",
    summaryKey: "REDCROWN_BESTIARY.RecallKnowledge.CritFailureDesc",
    maxBlocks: 0,
    autoReveals: []
  }
});

/**
 * ApplicationV2 dialog triggered when the GM clicks an Identifying Threats degree of success
 * in the Reveals block. Shows automatic reveals and lets the GM pick the allowed number of Stat Blocks.
 */
export class RevealDialogApp extends HandlebarsApplicationMixin(ApplicationV2) {
  /**
   * @param {object} options
   * @param {string} options.entryId
   * @param {"criticalSuccess"|"success"|"failure"|"criticalFailure"} options.outcome
   */
  constructor(options = {}) {
    super(options);
    this.entryId = options.entryId;
    this.outcome = OUTCOME_CONFIG[options.outcome] ? options.outcome : "success";
  }

  static DEFAULT_OPTIONS = {
    id: `${MODULE_ID}-reveal-dialog`,
    classes: ["redcrown-bestiary", "redcrown-dialog", "redcrown-reveal-dialog"],
    tag: "form",
    position: {
      width: 500,
      height: "auto"
    },
    window: {
      icon: "fa-solid fa-eye",
      resizable: false
    },
    form: {
      handler: RevealDialogApp.#onSubmit,
      submitOnChange: false,
      closeOnSubmit: true
    },
    actions: {
      cancel: RevealDialogApp.#onCancel
    }
  };

  static PARTS = {
    form: {
      template: TEMPLATES.REVEAL_DIALOG
    }
  };

  get title() {
    const cfg = OUTCOME_CONFIG[this.outcome];
    const entry = BestiaryStore.getEntry(this.entryId, "gm");
    const outcomeLabel = game.i18n.localize(cfg.titleKey);
    return entry ? `${outcomeLabel} — ${entry.name}` : outcomeLabel;
  }

  async _prepareContext() {
    const entry = BestiaryStore.getEntry(this.entryId, "gm");
    if (!entry) return { missing: true };

    const cfg = OUTCOME_CONFIG[this.outcome];
    const vis = entry.visibility ?? {};
    const unlockedBlocks = vis.blocks ?? {};

    const autoItems = cfg.autoReveals.map((item) => ({
      field: item.field,
      label: game.i18n.localize(item.labelKey),
      alreadyRevealed: Boolean(vis[item.field])
    }));

    const blockChoices = STAT_BLOCKS.map((blk) => ({
      id: blk.id,
      label: game.i18n.localize(blk.labelKey),
      alreadyUnlocked: Boolean(unlockedBlocks[blk.id])
    }));

    const remainingLockedCount = blockChoices.filter((b) => !b.alreadyUnlocked).length;
    const effectiveMaxBlocks = Math.min(cfg.maxBlocks, remainingLockedCount);

    return {
      missing: false,
      entryId: entry.id,
      creatureName: entry.name,
      outcomeKey: cfg.key,
      cssClass: cfg.cssClass,
      icon: cfg.icon,
      outcomeLabel: game.i18n.localize(cfg.titleKey),
      outcomeSummary: game.i18n.localize(cfg.summaryKey),
      isCriticalFailure: cfg.key === "criticalFailure",
      hasAutoItems: autoItems.length > 0,
      autoItems,
      showBlockPicker: cfg.maxBlocks > 0,
      maxBlocks: cfg.maxBlocks,
      effectiveMaxBlocks,
      allBlocksUnlocked: cfg.maxBlocks > 0 && remainingLockedCount === 0,
      blockChoices
    };
  }

  /**
   * Enforce the maximum selectable Stat Blocks live as the GM checks/unchecks boxes.
   */
  _onRender(context, options) {
    super._onRender?.(context, options);
    if (!context.showBlockPicker || !this.element) return;

    const maxAllowed = context.effectiveMaxBlocks;
    const checkboxes = Array.from(
      this.element.querySelectorAll('input[name="revealBlock"]:not([data-already-unlocked="true"])')
    );
    const counterEl = this.element.querySelector(".rcb-pick-counter");

    const syncSelectionLimit = () => {
      const checkedCount = checkboxes.filter((cb) => cb.checked).length;
      if (counterEl) {
        counterEl.textContent = `${checkedCount} / ${maxAllowed}`;
      }
      for (const cb of checkboxes) {
        cb.disabled = !cb.checked && checkedCount >= maxAllowed;
        cb.closest(".rcb-block-pick-card")?.classList.toggle("is-picked", cb.checked);
        cb.closest(".rcb-block-pick-card")?.classList.toggle("is-disabled", cb.disabled);
      }
    };

    for (const cb of checkboxes) {
      cb.addEventListener("change", syncSelectionLimit);
    }
    syncSelectionLimit();
  }

  static async #onSubmit(_event, form) {
    if (!game.user.isGM) return;

    const cfg = OUTCOME_CONFIG[this.outcome];
    if (cfg.key === "criticalFailure") return;

    const selectedBlocks = Array.from(
      form.querySelectorAll('input[name="revealBlock"]:checked:not([data-already-unlocked="true"])')
    )
      .map((el) => Number(el.value))
      .filter((n) => Number.isFinite(n) && n >= 1 && n <= 8)
      .slice(0, cfg.maxBlocks);

    const visibilityPatch = {};
    for (const item of cfg.autoReveals) {
      visibilityPatch[item.field] = true;
    }

    await BestiaryStore.applyRevealOutcome(this.entryId, {
      visibility: visibilityPatch,
      blocks: selectedBlocks
    });
  }

  static #onCancel() {
    this.close();
  }
}