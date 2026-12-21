import {
  DC_BY_LEVEL,
  FLAGS,
  LORE_ADJUSTMENTS,
  MODULE_ID,
  RARITY_DC_CAPS,
  RARITY_LABELS,
  SKILL_LABELS,
  TEMPLATES,
  TRAIT_TO_RK_SKILLS
} from "../constants.mjs";

/**
 * Look up the Pathfinder GM Core Standard DC by Level.
 * Extrapolates by +2 per level above 25; clamps below -1 to level -1.
 * @param {number} level
 * @returns {number}
 */
export function getStandardDCByLevel(level) {
  const numericLevel = Number.isFinite(Number(level)) ? Math.floor(Number(level)) : 0;
  if (numericLevel < -1) return DC_BY_LEVEL["-1"];
  if (numericLevel > 25) return DC_BY_LEVEL[25] + (numericLevel - 25) * 2;
  return DC_BY_LEVEL[String(numericLevel)] ?? DC_BY_LEVEL[numericLevel] ?? 14;
}

/**
 * Calculate Recall Knowledge DCs using the "Identifying Threats" rules:
 *  - Base DC = Standard DC by Level (NO rarity adjustment, NO progressive increase).
 *  - Capped by rarity max BEFORE Lore reductions:
 *      Common <= 27, Uncommon <= 34, Rare <= 40, Unique = uncapped.
 *  - Unspecific Lore = cappedBaseDC - 2
 *  - Specific Lore   = cappedBaseDC - 5
 *
 * @param {object} params
 * @param {number} params.level
 * @param {string} [params.rarity="common"]
 * @param {number|null} [params.customBaseDC=null]
 * @returns {{
 *   levelDC: number,
 *   rarity: string,
 *   rarityCap: number|null,
 *   isCapped: boolean,
 *   isCustom: boolean,
 *   baseDC: number,
 *   unspecificLoreDC: number,
 *   specificLoreDC: number
 * }}
 */
export function calculateRecallKnowledgeDCs({ level = 0, rarity = "common", customBaseDC = null } = {}) {
  const normalizedRarity = String(rarity || "common").toLowerCase();
  const levelDC = getStandardDCByLevel(level);
  const rarityCap = Object.hasOwn(RARITY_DC_CAPS, normalizedRarity)
    ? RARITY_DC_CAPS[normalizedRarity]
    : RARITY_DC_CAPS.common;

  const hasCustom = customBaseDC !== null && customBaseDC !== "" && Number.isFinite(Number(customBaseDC));
  let baseDC;
  let isCapped = false;

  if (hasCustom) {
    baseDC = Math.round(Number(customBaseDC));
  } else if (rarityCap !== null && levelDC > rarityCap) {
    baseDC = rarityCap;
    isCapped = true;
  } else {
    baseDC = levelDC;
  }

  return {
    levelDC,
    rarity: normalizedRarity,
    rarityCap,
    isCapped,
    isCustom: hasCustom,
    baseDC,
    unspecificLoreDC: baseDC + LORE_ADJUSTMENTS.unspecific,
    specificLoreDC: baseDC + LORE_ADJUSTMENTS.specific
  };
}

/**
 * Derive applicable Recall Knowledge skills and suggested Lores from a PF2e NPC Actor.
 * @param {Actor} actor
 * @param {string} category
 * @returns {{ skills: string[], unspecificLores: string[], specificLores: string[], customBaseDC: null }}
 */
export function deriveIdentificationData(actor, category = "") {
  const skillSet = new Set();

  // 1. Prefer PF2e's computed identification skills if present on the NPC
  const pf2eSkills = actor?.identificationDCs?.skills;
  if (Array.isArray(pf2eSkills) && pf2eSkills.length > 0) {
    for (const slug of pf2eSkills) {
      if (typeof slug === "string" && slug.trim()) {
        skillSet.add(slug.toLowerCase());
      }
    }
  }

  // 2. Augment / fallback via creature traits
  const traits = Array.isArray(actor?.system?.traits?.value) ? actor.system.traits.value : [];
  if (skillSet.size === 0) {
    for (const trait of traits) {
      const mapped = TRAIT_TO_RK_SKILLS[String(trait).toLowerCase()];
      if (mapped) {
        for (const slug of mapped) skillSet.add(slug);
      }
    }
  }

  // 3. Final safe fallback if a creature has no matching identification traits
  if (skillSet.size === 0) {
    skillSet.add("society");
  }

  const unspecificLores = [];
  if (category && category !== "Uncategorized") {
    unspecificLores.push(`${category} Lore`);
  }

  const specificLores = [];
  if (actor?.name) {
    specificLores.push(`${actor.name} Lore`);
  }

  return {
    skills: Array.from(skillSet).sort(),
    unspecificLores,
    specificLores,
    customBaseDC: null
  };
}

/**
 * Return localized Identifying Threats degree-of-success reference data.
 */
export function getIdentifyingThreatsOutcomes() {
  return [
    {
      key: "criticalSuccess",
      cssClass: "crit-success",
      label: game.i18n.localize("REDCROWN_BESTIARY.RecallKnowledge.CritSuccess"),
      description: game.i18n.localize("REDCROWN_BESTIARY.RecallKnowledge.CritSuccessDesc")
    },
    {
      key: "success",
      cssClass: "success",
      label: game.i18n.localize("REDCROWN_BESTIARY.RecallKnowledge.Success"),
      description: game.i18n.localize("REDCROWN_BESTIARY.RecallKnowledge.SuccessDesc")
    },
    {
      key: "failure",
      cssClass: "failure",
      label: game.i18n.localize("REDCROWN_BESTIARY.RecallKnowledge.Failure"),
      description: game.i18n.localize("REDCROWN_BESTIARY.RecallKnowledge.FailureDesc")
    },
    {
      key: "criticalFailure",
      cssClass: "crit-failure",
      label: game.i18n.localize("REDCROWN_BESTIARY.RecallKnowledge.CritFailure"),
      description: game.i18n.localize("REDCROWN_BESTIARY.RecallKnowledge.CritFailureDesc")
    }
  ];
}

/**
 * Format a clean PF2e inline @Check command with secret + concentrate traits and hidden DC.
 * @param {string} skillSlug
 * @param {number} dc
 * @param {string} label
 * @returns {string}
 */
function buildInlineCheckMarkup(skillSlug, dc, label) {
  const safeLabel = String(label).replace(/[|\]]/g, "");
  return `@Check[type:${skillSlug}|dc:${dc}|traits:concentrate,secret,action:recall-knowledge|showDC:gm]{${safeLabel}}`;
}

/**
 * Post a stylized Redcrown Recall Knowledge prompt card to Foundry chat so players can roll.
 * Respects name revelation so unrevealed creatures are never spoiled in chat.
 *
 * @param {object} entry - Full GM Bestiary entry
 * @param {object} [options]
 * @param {string|null} [options.skillFilter=null] - Specific skill slug, "unspecific", "specific", or null for all
 * @returns {Promise<ChatMessage|null>}
 */
export async function postRecallKnowledgeCard(entry, { skillFilter = null } = {}) {
  if (!game.user.isGM) {
    ui.notifications.warn(game.i18n.localize("REDCROWN_BESTIARY.Notifications.GMOnly"));
    return null;
  }

  const dcs = calculateRecallKnowledgeDCs({
    level: entry.level,
    rarity: entry.rarity,
    customBaseDC: entry.recallKnowledge?.customBaseDC ?? null
  });

  const displayName = entry.visibility?.nameRevealed
    ? entry.name
    : (entry.maskedName || game.i18n.localize("REDCROWN_BESTIARY.Identity.UnknownCreature"));

  const allSkills = Array.isArray(entry.recallKnowledge?.skills) && entry.recallKnowledge.skills.length
    ? entry.recallKnowledge.skills
    : ["society"];

  const includeStandard = !skillFilter || (skillFilter !== "unspecific" && skillFilter !== "specific");
  const includeUnspecific = !skillFilter || skillFilter === "unspecific";
  const includeSpecific = !skillFilter || skillFilter === "specific";

  const selectedSkills = includeStandard
    ? (skillFilter ? allSkills.filter((s) => s === skillFilter) : allSkills)
    : [];

  // Build PF2e native @Check buttons for standard skills
  const TextEditorImpl = foundry.applications.ux.TextEditor.implementation;
  const skillChecks = [];
  for (const slug of selectedSkills) {
    const label = SKILL_LABELS[slug] ?? slug.charAt(0).toUpperCase() + slug.slice(1);
    const rawMarkup = buildInlineCheckMarkup(slug, dcs.baseDC, label);
    const enrichedHtml = await TextEditorImpl.enrichHTML(rawMarkup, { async: true });
    skillChecks.push({
      slug,
      label,
      dc: dcs.baseDC,
      enrichedHtml
    });
  }

  const templateData = {
    entryId: entry.id,
    displayName,
    trueName: entry.name,
    nameIsMasked: !entry.visibility?.nameRevealed,
    img: entry.img,
    dcs,
    rarityLabel: RARITY_LABELS[dcs.rarity] ?? dcs.rarity,
    skillChecks,
    includeUnspecific,
    includeSpecific,
    unspecificLores: entry.recallKnowledge?.unspecificLores ?? [],
    specificLores: entry.recallKnowledge?.specificLores ?? [],
    outcomes: getIdentifyingThreatsOutcomes()
  };

  const content = await foundry.applications.handlebars.renderTemplate(
    TEMPLATES.CHAT_RK_CARD,
    templateData
  );

  const message = await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ alias: game.i18n.localize("REDCROWN_BESTIARY.Title") }),
    content,
    flags: {
      [MODULE_ID]: {
        [FLAGS.CHAT_RK]: {
          entryId: entry.id,
          displayName,
          baseDC: dcs.baseDC,
          unspecificLoreDC: dcs.unspecificLoreDC,
          specificLoreDC: dcs.specificLoreDC
        }
      }
    }
  });

  ui.notifications.info(
    game.i18n.format("REDCROWN_BESTIARY.Notifications.ChatSent", { name: displayName })
  );
  return message;
}

/**
 * Resolve the Actor that should roll a Recall Knowledge Lore check for the clicking user.
 * @returns {Actor|null}
 */
function resolveRollingActor() {
  const controlled = canvas?.tokens?.controlled ?? [];
  if (controlled.length > 0 && controlled[0].actor) {
    return controlled[0].actor;
  }
  return game.user.character ?? null;
}

/**
 * Extract all Lore skills available on a PF2e Actor.
 * @param {Actor} actor
 * @returns {Array<{ slug: string, label: string, mod: number, statistic: object }>}
 */
function getActorLoreSkills(actor) {
  const lores = [];
  const skills = actor?.skills ?? {};

  for (const [slug, stat] of Object.entries(skills)) {
    if (!stat) continue;
    if (stat.lore === true || slug.endsWith("-lore")) {
      lores.push({
        slug,
        label: stat.label ?? slug,
        mod: stat.mod ?? 0,
        statistic: stat
      });
    }
  }

  return lores.sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * Handle a player clicking the "Unspecific Lore (-2)" or "Specific Lore (-5)" button
 * on a Redcrown Recall Knowledge chat card.
 *
 * @param {ChatMessage} message
 * @param {"unspecific"|"specific"} loreTier
 * @param {Event} event
 */
export async function handleLoreRollButtonClick(message, loreTier, event) {
  const flagData = message?.getFlag(MODULE_ID, FLAGS.CHAT_RK);
  if (!flagData) return;

  const actor = resolveRollingActor();
  if (!actor) {
    ui.notifications.warn(game.i18n.localize("REDCROWN_BESTIARY.RecallKnowledge.NoActor"));
    return;
  }

  const loreSkills = getActorLoreSkills(actor);
  if (loreSkills.length === 0) {
    ui.notifications.warn(game.i18n.localize("REDCROWN_BESTIARY.RecallKnowledge.NoLoreSkills"));
    return;
  }

  const dcValue = loreTier === "specific" ? flagData.specificLoreDC : flagData.unspecificLoreDC;
  const tierLabel = loreTier === "specific"
    ? game.i18n.localize("REDCROWN_BESTIARY.RecallKnowledge.SpecificLore")
    : game.i18n.localize("REDCROWN_BESTIARY.RecallKnowledge.UnspecificLore");

  let chosenLore = loreSkills[0];

  if (loreSkills.length > 1) {
    const optionsHtml = loreSkills
      .map((l) => {
        const sign = l.mod >= 0 ? "+" : "";
        return `<option value="${l.slug}">${foundry.utils.escapeHTML(l.label)} (${sign}${l.mod})</option>`;
      })
      .join("");

    const promptText = game.i18n.format("REDCROWN_BESTIARY.RecallKnowledge.ChooseLorePrompt", {
      tier: tierLabel
    });

    const selectedSlug = await foundry.applications.api.DialogV2.prompt({
      window: {
        title: game.i18n.localize("REDCROWN_BESTIARY.RecallKnowledge.ChooseLoreTitle")
      },
      content: `
        <div class="redcrown-lore-picker">
          <p>${promptText}</p>
          <div class="form-group">
            <select name="loreSlug" style="width: 100%;">${optionsHtml}</select>
          </div>
        </div>
      `,
      ok: {
        label: game.i18n.localize("REDCROWN_BESTIARY.RecallKnowledge.Title"),
        callback: (_event, button) => button.form.elements.loreSlug?.value
      },
      rejectClose: false
    });

    if (!selectedSlug) return;
    chosenLore = loreSkills.find((l) => l.slug === selectedSlug) ?? loreSkills[0];
  }

  const rollOptions = {
    event,
    dc: {
      value: dcValue,
      visible: false
    },
    traits: ["concentrate", "secret", "action:recall-knowledge"],
    rollMode: CONST.DICE_ROLL_MODES.BLIND,
    label: `${game.i18n.localize("REDCROWN_BESTIARY.RecallKnowledge.Title")}: ${chosenLore.label} (${tierLabel})`
  };

  // Invoke PF2e Statistic#roll (or Statistic#check.roll depending on PF2e version)
  if (typeof chosenLore.statistic?.roll === "function") {
    await chosenLore.statistic.roll(rollOptions);
  } else if (typeof chosenLore.statistic?.check?.roll === "function") {
    await chosenLore.statistic.check.roll(rollOptions);
  }
}