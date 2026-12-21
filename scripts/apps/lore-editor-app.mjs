import { MODULE_ID, TEMPLATES } from "../constants.mjs";
import { BestiaryStore } from "../data/store.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * ApplicationV2 dialog for editing a creature's Epigraph, General Lore, and GM Private Notes
 * using Foundry v14 native <prose-mirror> elements.
 */
export class LoreEditorApp extends HandlebarsApplicationMixin(ApplicationV2) {
  /**
   * @param {object} options
   * @param {string} options.entryId
   */
  constructor(options = {}) {
    super(options);
    this.entryId = options.entryId;
  }

  static DEFAULT_OPTIONS = {
    id: `${MODULE_ID}-lore-editor`,
    classes: ["redcrown-bestiary", "redcrown-dialog", "redcrown-lore-editor"],
    tag: "form",
    position: {
      width: 680,
      height: 640
    },
    window: {
      icon: "fa-solid fa-feather-pointed",
      resizable: true
    },
    form: {
      handler: LoreEditorApp.#onSubmit,
      submitOnChange: false,
      closeOnSubmit: true
    },
    actions: {
      cancel: LoreEditorApp.#onCancel
    }
  };

  static PARTS = {
    form: {
      template: TEMPLATES.LORE_EDITOR
    }
  };

  get title() {
    const entry = BestiaryStore.getEntry(this.entryId, "gm");
    const base = game.i18n.localize("REDCROWN_BESTIARY.Lore.EditLore");
    return entry ? `${base}: ${entry.name}` : base;
  }

  async _prepareContext() {
    const entry = BestiaryStore.getEntry(this.entryId, "gm");
    if (!entry) return { missing: true };

    const TextEditorImpl = foundry.applications.ux.TextEditor.implementation;
    const generalRaw = entry.lore?.general ?? "";
    const gmNotesRaw = entry.lore?.gmNotes ?? "";

    const [generalEnriched, gmNotesEnriched] = await Promise.all([
      TextEditorImpl.enrichHTML(generalRaw, { async: true, secrets: true }),
      TextEditorImpl.enrichHTML(gmNotesRaw, { async: true, secrets: true })
    ]);

    return {
      missing: false,
      entryId: entry.id,
      name: entry.name,
      loreRevealed: Boolean(entry.visibility?.loreRevealed),
      epigraph: entry.lore?.epigraph ?? "",
      epigraphAuthor: entry.lore?.epigraphAuthor ?? "",
      generalRaw,
      generalEnriched,
      gmNotesRaw,
      gmNotesEnriched
    };
  }

  static async #onSubmit(_event, _form, formData) {
    if (!game.user.isGM) return;
    const data = formData.object;

    await BestiaryStore.updateEntry(this.entryId, {
      visibility: {
        loreRevealed: Boolean(data.loreRevealed)
      },
      lore: {
        epigraph: String(data.epigraph ?? "").trim(),
        epigraphAuthor: String(data.epigraphAuthor ?? "").trim(),
        general: String(data.general ?? ""),
        gmNotes: String(data.gmNotes ?? "")
      }
    });
  }

  static #onCancel() {
    this.close();
  }
}