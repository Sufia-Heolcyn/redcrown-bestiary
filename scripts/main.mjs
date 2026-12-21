import {
  FLAGS,
  HOOKS,
  MODULE_ID,
  TEMPLATES
} from "./constants.mjs";
import { BestiaryStore } from "./data/store.mjs";
import {
  calculateRecallKnowledgeDCs,
  handleLoreRollButtonClick,
  postRecallKnowledgeCard
} from "./rules/recall-knowledge.mjs";
import { RedcrownBestiaryApp } from "./apps/bestiary-app.mjs";

/* -------------------------------------------- */
/*  Initialization & Template Preloading        */
/* -------------------------------------------- */

Hooks.once("init", async () => {
  BestiaryStore.registerSettings();

  // Preload all templates & partials so Handlebars partial paths resolve cleanly
  await foundry.applications.handlebars.loadTemplates(Object.values(TEMPLATES));

  // Expose public API for macros & integrations
  const mod = game.modules.get(MODULE_ID);
  if (mod) {
    mod.api = {
      open: (entryId = null) => RedcrownBestiaryApp.open(entryId),
      store: BestiaryStore,
      calculateRecallKnowledgeDCs,
      postRecallKnowledgeCard
    };
  }
});

/* -------------------------------------------- */
/*  Reactive Updates                            */
/* -------------------------------------------- */

Hooks.on(HOOKS.UPDATED, () => {
  RedcrownBestiaryApp.refreshIfOpen();
});

// Keep GM clients synced if another GM modifies the master JournalEntry directly
Hooks.on("updateJournalEntry", (journal) => {
  if (!game.user?.isGM) return;
  if (journal.getFlag(MODULE_ID, FLAGS.IS_DATABASE) === true) {
    RedcrownBestiaryApp.refreshIfOpen();
  }
});

/* -------------------------------------------- */
/*  Scene Controls Button (GM & Players)        */
/* -------------------------------------------- */

Hooks.on("getSceneControlButtons", (controls) => {
  const tokenControls = controls?.tokens;
  if (!tokenControls?.tools) return;

  tokenControls.tools[MODULE_ID] = {
    name: MODULE_ID,
    title: game.i18n.localize("REDCROWN_BESTIARY.ToolHint"),
    icon: "fa-solid fa-book-skull",
    button: true,
    visible: true,
    onChange: () => RedcrownBestiaryApp.open()
  };
});

/* -------------------------------------------- */
/*  NPC Sheet Header Control (GM Only)          */
/* -------------------------------------------- */

async function handleImportAndOpen(actor) {
  if (!game.user?.isGM || !actor) return;
  const { entry } = await BestiaryStore.importFromActor(actor);
  if (entry) {
    RedcrownBestiaryApp.open(entry.id);
  }
}

// ApplicationV2 Actor Sheets (Foundry v14 native)
Hooks.on("getHeaderControlsApplicationV2", (app, controls) => {
  if (!game.user?.isGM) return;
  const actor = app?.document;
  if (!(actor instanceof Actor) || actor.type !== "npc") return;

  const existing = BestiaryStore.findBySourceUuid(actor.uuid);
  controls.push({
    icon: "fa-solid fa-book-skull",
    label: existing
      ? game.i18n.localize("REDCROWN_BESTIARY.Header.OpenInBestiary")
      : game.i18n.localize("REDCROWN_BESTIARY.Header.AddFromSheet"),
    action: "redcrownBestiaryAdd",
    onClick: () => handleImportAndOpen(actor)
  });
});

// Fallback for PF2e sheets that emit legacy ActorSheet header buttons
Hooks.on("getActorSheetHeaderButtons", (sheet, buttons) => {
  if (!game.user?.isGM) return;
  const actor = sheet?.actor ?? sheet?.document;
  if (!actor || actor.type !== "npc") return;

  // Avoid duplicate button if AppV2 hook already attached
  if (buttons.some((b) => b.class === "redcrown-bestiary-btn")) return;

  const existing = BestiaryStore.findBySourceUuid(actor.uuid);
  buttons.unshift({
    label: existing
      ? game.i18n.localize("REDCROWN_BESTIARY.Header.OpenInBestiary")
      : game.i18n.localize("REDCROWN_BESTIARY.Header.AddFromSheet"),
    class: "redcrown-bestiary-btn",
    icon: "fa-solid fa-book-skull",
    onclick: () => handleImportAndOpen(actor)
  });
});

/* -------------------------------------------- */
/*  Actor Directory Context Menu (GM Only)      */
/* -------------------------------------------- */

Hooks.on("getActorContextOptions", (_app, options) => {
  options.push({
    name: game.i18n.localize("REDCROWN_BESTIARY.Header.ContextAdd"),
    icon: '<i class="fa-solid fa-book-skull"></i>',
    condition: (li) => {
      if (!game.user?.isGM) return false;
      const el = li instanceof HTMLElement ? li : li?.[0];
      const actorId = el?.dataset?.entryId ?? el?.dataset?.documentId;
      const actor = game.actors.get(actorId);
      return actor?.type === "npc";
    },
    callback: async (li) => {
      const el = li instanceof HTMLElement ? li : li?.[0];
      const actorId = el?.dataset?.entryId ?? el?.dataset?.documentId;
      const actor = game.actors.get(actorId);
      if (actor) await handleImportAndOpen(actor);
    }
  });
});

/* -------------------------------------------- */
/*  Chat Card Interaction (Foundry v14 Native)  */
/* -------------------------------------------- */

Hooks.on("renderChatMessageHTML", (message, html) => {
  const card = html.querySelector(".rcb-chat-card");
  if (!card) return;

  // Strip GM-only reference footer from player chat views
  if (!game.user?.isGM) {
    card.querySelectorAll(".rcb-gm-only").forEach((el) => el.remove());
  }

  // Unspecific & Specific Lore roll buttons
  card.querySelectorAll('[data-rcb-action="roll-lore-rk"]').forEach((btn) => {
    btn.addEventListener("click", async (event) => {
      event.preventDefault();
      const loreTier = btn.dataset.loreTier === "specific" ? "specific" : "unspecific";
      await handleLoreRollButtonClick(message, loreTier, event);
    });
  });

  // GM shortcut button to open the creature directly in Redcrown Bestiary
  card.querySelectorAll('[data-rcb-action="open-bestiary-entry"]').forEach((btn) => {
    btn.addEventListener("click", (event) => {
      event.preventDefault();
      if (!game.user?.isGM) return;
      const entryId = btn.dataset.entryId || null;
      RedcrownBestiaryApp.open(entryId);
    });
  });
});