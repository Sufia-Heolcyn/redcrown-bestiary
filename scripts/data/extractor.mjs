import {
  ASSETS,
  CREATURE_CATEGORY_TRAITS,
  SKILL_LABELS
} from "../constants.mjs";
import { deriveIdentificationData } from "../rules/recall-knowledge.mjs";

/**
 * Convert a slug (e.g. "cold-iron" or "void-healing") into Title Case.
 * @param {string} slug
 * @returns {string}
 */
function humanizeSlug(slug) {
  if (!slug || typeof slug !== "string") return "";
  return slug
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/**
 * Resolve a clean display category from a PF2e creature's traits.
 * @param {string[]} traits
 * @returns {string}
 */
function resolvePrimaryCategory(traits) {
  const lowerTraits = traits.map((t) => String(t).toLowerCase());
  for (const canonical of CREATURE_CATEGORY_TRAITS) {
    if (lowerTraits.includes(canonical)) {
      return humanizeSlug(canonical);
    }
  }
  return "Uncategorized";
}

/**
 * Normalize an immunity, weakness, or resistance entry into a lightweight plain object.
 * @param {object} entry
 * @param {"immunity"|"weakness"|"resistance"} kind
 * @returns {object}
 */
function normalizeIWR(entry, kind) {
  const type = String(entry?.type ?? "unknown");
  const label = entry?.typeLabel || entry?.label || humanizeSlug(type);
  const exceptions = Array.isArray(entry?.exceptions)
    ? entry.exceptions
        .map((e) => (typeof e === "string" ? humanizeSlug(e) : String(e?.label ?? e?.type ?? "")))
        .filter(Boolean)
    : [];

  const base = {
    id: foundry.utils.randomID(8),
    type,
    label: typeof label === "string" ? label : humanizeSlug(type),
    exceptions,
    hidden: false
  };

  if (kind === "weakness" || kind === "resistance") {
    base.value = Number(entry?.value ?? 0);
  }

  if (kind === "resistance") {
    base.doubleVs = Array.isArray(entry?.doubleVs)
      ? entry.doubleVs
          .map((d) => (typeof d === "string" ? humanizeSlug(d) : String(d?.label ?? d?.type ?? "")))
          .filter(Boolean)
      : [];
  }

  return base;
}

/**
 * Extract Block 1: Armor & Vitals.
 */
function extractBlock1(actor) {
  const ac = actor.system?.attributes?.ac ?? {};
  const hp = actor.system?.attributes?.hp ?? {};
  return {
    ac: {
      value: Number(ac.value ?? 10),
      details: String(ac.details ?? "").trim()
    },
    hp: {
      value: Number(hp.value ?? hp.max ?? 0),
      max: Number(hp.max ?? 0),
      temp: Number(hp.temp ?? 0),
      details: String(hp.details ?? "").trim()
    }
  };
}

/**
 * Extract Block 2: Weakness & Resistance (Immunities, Weaknesses, Resistances).
 */
function extractBlock2(actor) {
  const attrs = actor.system?.attributes ?? {};
  const immunities = Array.isArray(attrs.immunities)
    ? attrs.immunities.map((i) => normalizeIWR(i, "immunity"))
    : [];
  const weaknesses = Array.isArray(attrs.weaknesses)
    ? attrs.weaknesses.map((w) => normalizeIWR(w, "weakness"))
    : [];
  const resistances = Array.isArray(attrs.resistances)
    ? attrs.resistances.map((r) => normalizeIWR(r, "resistance"))
    : [];

  return { immunities, weaknesses, resistances };
}

/**
 * Extract Block 3: Saving Throws.
 */
function extractBlock3(actor) {
  const sysSaves = actor.system?.saves ?? {};
  const prepSaves = actor.saves ?? {};
  const readSave = (key) => ({
    value: Number(prepSaves[key]?.mod ?? sysSaves[key]?.value ?? 0),
    detail: String(sysSaves[key]?.saveDetail ?? "").trim()
  });

  return {
    fortitude: readSave("fortitude"),
    reflex: readSave("reflex"),
    will: readSave("will"),
    allSavesDetail: String(actor.system?.attributes?.allSaves?.value ?? "").trim()
  };
}

/**
 * Extract Block 4: Movement (PF2e v14 system.movement.speeds + legacy fallback).
 */
function extractBlock4(actor) {
  const movement = actor.system?.movement ?? {};
  const speedsObj = movement.speeds ?? null;
  const legacySpeed = actor.system?.attributes?.speed ?? {};

  let land = 0;
  const other = [];

  if (speedsObj && typeof speedsObj === "object") {
    land = Number(speedsObj.land?.value ?? speedsObj.land?.total ?? 0);
    for (const [type, spd] of Object.entries(speedsObj)) {
      if (type === "land" || !spd) continue;
      const val = Number(spd.value ?? spd.total ?? 0);
      if (Number.isFinite(val) && val > 0) {
        other.push({
          type,
          value: val,
          label: `${humanizeSlug(type)} ${val} ft.`
        });
      }
    }
  }

  if (land === 0 && Number(legacySpeed.value ?? legacySpeed.total ?? 0) > 0) {
    land = Number(legacySpeed.value ?? legacySpeed.total ?? 0);
  }

  if (other.length === 0 && Array.isArray(legacySpeed.otherSpeeds)) {
    for (const s of legacySpeed.otherSpeeds) {
      const val = Number(s?.value ?? s?.total ?? 0);
      if (s && Number.isFinite(val) && val > 0) {
        other.push({
          type: String(s.type ?? "other"),
          value: val,
          label: `${humanizeSlug(s.type ?? "Other")} ${val} ft.`
        });
      }
    }
  }

  const details = String(movement.details ?? legacySpeed.details ?? "").trim();
  return { land, other, details };
}

/**
 * Extract Block 5: Ability Modifiers.
 */
function extractBlock5(actor) {
  const ab = actor.system?.abilities ?? {};
  return {
    str: Number(ab.str?.mod ?? 0),
    dex: Number(ab.dex?.mod ?? 0),
    con: Number(ab.con?.mod ?? 0),
    int: Number(ab.int?.mod ?? 0),
    wis: Number(ab.wis?.mod ?? 0),
    cha: Number(ab.cha?.mod ?? 0)
  };
}

/**
 * Extract Block 6: Perception & Senses (guards Infinity range on Darkvision).
 */
function extractBlock6(actor) {
  const perceptionMod = Number(
    actor.perception?.mod ??
    actor.system?.perception?.mod ??
    actor.system?.attributes?.perception?.value ??
    0
  );

  const rawSenses = actor.system?.perception?.senses ?? actor.system?.traits?.senses ?? [];
  const senses = [];

  if (Array.isArray(rawSenses)) {
    for (const s of rawSenses) {
      if (!s) continue;
      if (typeof s === "string") {
        senses.push({ type: s, acuity: null, range: null, label: humanizeSlug(s) });
        continue;
      }
      const rawRange = Number(s.range);
      const hasFiniteRange = Number.isFinite(rawRange) && rawRange > 0;
      const baseName = s.label || humanizeSlug(s.type ?? "");
      const parts = [baseName];
      if (
        s.acuity &&
        s.acuity !== "precise" &&
        !baseName.toLowerCase().includes(String(s.acuity).toLowerCase())
      ) {
        parts.push(`(${s.acuity})`);
      }
      if (hasFiniteRange && !baseName.includes("ft.")) {
        parts.push(`${rawRange} ft.`);
      }
      senses.push({
        type: String(s.type ?? ""),
        acuity: s.acuity ?? null,
        range: hasFiniteRange ? rawRange : null,
        label: parts.join(" ").trim()
      });
    }
  }

  const details = String(
    actor.system?.perception?.details ??
    actor.system?.perception?.vision ??
    ""
  ).trim();

  return {
    perception: perceptionMod,
    senses,
    details: details === "true" || details === "false" ? "" : details
  };
}

/**
 * Extract Block 7: Trained & Notable Skills only (excludes untrained core skills).
 */
function extractBlock7(actor) {
  const skills = [];
  const seen = new Set();

  const sourceSkills = actor._source?.system?.skills ?? {};
  const hasSourceSkills = Object.keys(sourceSkills).length > 0;
  const sysSkills = actor.system?.skills ?? {};

  for (const [slug, data] of Object.entries(sysSkills)) {
    if (!data) continue;
    const isTrainedOrNotable = hasSourceSkills
      ? (Object.hasOwn(sourceSkills, slug) || data.visible === true)
      : (data.visible === true || Number(data.rank ?? 0) > 0);
    if (!isTrainedOrNotable) continue;

    const mod = Number(actor.skills?.[slug]?.mod ?? data.base ?? data.value ?? 0);
    const label = actor.skills?.[slug]?.label || SKILL_LABELS[slug] || humanizeSlug(slug);
    skills.push({
      id: foundry.utils.randomID(8),
      slug,
      label,
      value: mod,
      special: Array.isArray(data.special)
        ? data.special.map((sp) => `${sp.label ?? ""} +${sp.base ?? ""}`.trim()).filter(Boolean)
        : [],
      hidden: false
    });
    seen.add(slug);
  }

  // Also capture explicit Lore items on the NPC if not already included
  const loreItems = actor.itemTypes?.lore ?? [];
  for (const item of loreItems) {
    const slug = item.slug || item.name.toLowerCase().replace(/\s+/g, "-");
    if (seen.has(slug)) continue;
    const mod = Number(actor.skills?.[slug]?.mod ?? item.system?.mod?.value ?? 0);
    skills.push({
      id: foundry.utils.randomID(8),
      slug,
      label: item.name,
      value: mod,
      special: [],
      hidden: false
    });
    seen.add(slug);
  }

  skills.sort((a, b) => a.label.localeCompare(b.label));
  return { skills };
}

/**
 * Format PF2e damageRolls object on an NPC melee/ranged strike item into a readable string.
 * @param {Record<string, object>} damageRolls
 * @returns {string}
 */
function formatStrikeDamage(damageRolls) {
  if (!damageRolls || typeof damageRolls !== "object") return "";
  return Object.values(damageRolls)
    .filter((d) => d && d.damage)
    .map((d) => {
      const parts = [d.damage];
      if (d.category) parts.push(d.category);
      if (d.damageType) parts.push(d.damageType);
      return parts.join(" ");
    })
    .join(" plus ");
}

/**
 * Map a PF2e action item's cost to a compact glyph code ("1", "2", "3", "R", "F", "").
 * @param {Item} item
 * @returns {string}
 */
function resolveActionGlyph(item) {
  const actionType = item.system?.actionType?.value ?? "passive";
  if (actionType === "reaction") return "R";
  if (actionType === "free") return "F";
  if (actionType === "action") {
    const count = Number(item.system?.actions?.value ?? 1);
    return String(Math.min(Math.max(count, 1), 3));
  }
  return "";
}

/**
 * Extract Block 8: Abilities (Strikes, Actions, Reactions, Passives, Spellcasting).
 */
function extractBlock8(actor) {
  // 1. Strikes (from itemTypes.melee — covers both melee & ranged NPC attacks in PF2e)
  const meleeItems = actor.itemTypes?.melee ?? [];
  const strikes = meleeItems.map((item) => {
    const isMelee = item.isMelee !== undefined
      ? Boolean(item.isMelee)
      : item.system?.weaponType?.value !== "ranged";

    const bonus = Number(item.system?.bonus?.value ?? 0);
    const traits = Array.isArray(item.system?.traits?.value)
      ? item.system.traits.value.map(humanizeSlug)
      : [];
    const damage = formatStrikeDamage(item.system?.damageRolls);
    const effects = Array.isArray(item.system?.attackEffects?.value)
      ? item.system.attackEffects.value.map(humanizeSlug)
      : [];

    return {
      id: foundry.utils.randomID(8),
      name: item.name,
      melee: isMelee,
      bonus,
      traits,
      damage,
      effects,
      hidden: false
    };
  });

  // 2. Actions, Reactions, Free Actions, Passives
  const actionItems = actor.itemTypes?.action ?? [];
  const actions = [];
  const reactions = [];
  const passives = [];

  for (const item of actionItems) {
    const actionType = item.system?.actionType?.value ?? "passive";
    const traits = Array.isArray(item.system?.traits?.value)
      ? item.system.traits.value.map(humanizeSlug)
      : [];
    const description = String(item.system?.description?.value ?? "").trim();

    const record = {
      id: foundry.utils.randomID(8),
      name: item.name,
      actionGlyph: resolveActionGlyph(item),
      traits,
      description,
      hidden: false
    };

    if (actionType === "reaction") {
      reactions.push(record);
    } else if (actionType === "action" || actionType === "free") {
      actions.push(record);
    } else {
      passives.push(record);
    }
  }

  // 3. Spellcasting Entries & Spells
  const spellEntries = actor.itemTypes?.spellcastingEntry ?? [];
  const allSpells = actor.itemTypes?.spell ?? [];

  const spellcasting = spellEntries.map((entry) => {
    const tradition = entry.system?.tradition?.value
      ? humanizeSlug(entry.system.tradition.value)
      : "";
    const dc = Number(entry.system?.spelldc?.dc ?? 0);
    const attack = Number(entry.system?.spelldc?.value ?? 0);

    const entrySpells = allSpells
      .filter((sp) => sp.system?.location?.value === entry.id)
      .map((sp) => {
        const rawTraits = Array.isArray(sp.system?.traits?.value) ? sp.system.traits.value : [];
        const isCantrip = rawTraits.includes("cantrip") || Boolean(sp.isCantrip);
        const rank = isCantrip
          ? 0
          : Number(sp.system?.location?.heightenedLevel ?? sp.rank ?? sp.system?.level?.value ?? 1);
        const usesMax = Number(sp.system?.location?.uses?.max ?? 0);

        return {
          id: foundry.utils.randomID(8),
          name: sp.name,
          rank,
          isCantrip,
          uses: usesMax > 0 ? `${usesMax}/day` : "",
          hidden: false
        };
      })
      .sort((a, b) => b.rank - a.rank || a.name.localeCompare(b.name));

    return {
      id: foundry.utils.randomID(8),
      name: entry.name,
      tradition,
      dc,
      attack,
      spells: entrySpells,
      hidden: false
    };
  });

  return {
    strikes,
    actions,
    reactions,
    passives,
    spellcasting
  };
}

/**
 * Convert a PF2e NPC Actor into a lightweight, self-contained Redcrown Bestiary snapshot.
 * @param {Actor} actor
 * @returns {object}
 */
export function extractActorSnapshot(actor) {
  if (!actor || actor.type !== "npc") {
    throw new Error("Redcrown Bestiary can only extract snapshots from PF2e NPC Actors.");
  }

  const now = Date.now();
  const rawTraits = Array.isArray(actor.system?.traits?.value) ? actor.system.traits.value : [];
  const rarity = String(actor.system?.traits?.rarity ?? "common").toLowerCase();
  const size = String(actor.system?.traits?.size?.value ?? "med").toLowerCase();
  const level = Number(actor.system?.details?.level?.value ?? 0);
  const category = resolvePrimaryCategory(rawTraits);

  const publicNotes = String(actor.system?.details?.publicNotes ?? "").trim();
  const privateNotes = String(actor.system?.details?.privateNotes ?? "").trim();
  const blurb = String(actor.system?.details?.blurb ?? "").trim();

  const generalLore = publicNotes || (blurb ? `<p>${foundry.utils.escapeHTML(blurb)}</p>` : "");

  return {
    id: foundry.utils.randomID(12),
    sourceActorUuid: actor.uuid ?? null,
    createdAt: now,
    updatedAt: now,

    name: actor.name,
    maskedName: game.i18n.localize("REDCROWN_BESTIARY.Identity.UnknownCreature"),
    category,
    img: actor.img || ASSETS.UNKNOWN_CREATURE,
    level,
    rarity,
    size,
    traits: rawTraits.map(humanizeSlug),

    visibility: {
      discovered: false,
      nameRevealed: false,
      traitsRevealed: false,
      loreRevealed: false,
      blocks: {
        1: false,
        2: false,
        3: false,
        4: false,
        5: false,
        6: false,
        7: false,
        8: false
      }
    },

    recallKnowledge: deriveIdentificationData(actor, category),

    blocks: {
      1: extractBlock1(actor),
      2: extractBlock2(actor),
      3: extractBlock3(actor),
      4: extractBlock4(actor),
      5: extractBlock5(actor),
      6: extractBlock6(actor),
      7: extractBlock7(actor),
      8: extractBlock8(actor)
    },

    lore: {
      epigraph: "",
      epigraphAuthor: "",
      general: generalLore,
      gmNotes: privateNotes
    }
  };
}

/**
 * Re-apply hidden flags from an older list onto a freshly extracted list by matching name/label.
 * @param {Array<object>} oldList
 * @param {Array<object>} newList
 * @param {string} keyProp
 * @returns {Array<object>}
 */
function preserveHiddenFlags(oldList = [], newList = [], keyProp = "name") {
  const hiddenKeys = new Set(
    oldList.filter((item) => item?.hidden).map((item) => String(item[keyProp] ?? "").toLowerCase())
  );
  return newList.map((item) => ({
    ...item,
    hidden: hiddenKeys.has(String(item[keyProp] ?? "").toLowerCase())
  }));
}

/**
 * Merge a freshly extracted snapshot into an existing Bestiary entry,
 * preserving GM unlock states, custom lore, maskedName, category, RK overrides, and redactions.
 *
 * @param {object} existingEntry
 * @param {Actor} actor
 * @returns {object}
 */
export function mergeResyncedSnapshot(existingEntry, actor) {
  const fresh = extractActorSnapshot(actor);

  // Preserve individual item redaction toggles inside Blocks 2, 7, and 8
  fresh.blocks[2].immunities = preserveHiddenFlags(existingEntry.blocks?.[2]?.immunities, fresh.blocks[2].immunities, "label");
  fresh.blocks[2].weaknesses = preserveHiddenFlags(existingEntry.blocks?.[2]?.weaknesses, fresh.blocks[2].weaknesses, "label");
  fresh.blocks[2].resistances = preserveHiddenFlags(existingEntry.blocks?.[2]?.resistances, fresh.blocks[2].resistances, "label");
  fresh.blocks[7].skills = preserveHiddenFlags(existingEntry.blocks?.[7]?.skills, fresh.blocks[7].skills, "slug");

  fresh.blocks[8].strikes = preserveHiddenFlags(existingEntry.blocks?.[8]?.strikes, fresh.blocks[8].strikes, "name");
  fresh.blocks[8].actions = preserveHiddenFlags(existingEntry.blocks?.[8]?.actions, fresh.blocks[8].actions, "name");
  fresh.blocks[8].reactions = preserveHiddenFlags(existingEntry.blocks?.[8]?.reactions, fresh.blocks[8].reactions, "name");
  fresh.blocks[8].passives = preserveHiddenFlags(existingEntry.blocks?.[8]?.passives, fresh.blocks[8].passives, "name");
  fresh.blocks[8].spellcasting = preserveHiddenFlags(existingEntry.blocks?.[8]?.spellcasting, fresh.blocks[8].spellcasting, "name");

  return {
    ...fresh,
    id: existingEntry.id,
    createdAt: existingEntry.createdAt,
    updatedAt: Date.now(),
    maskedName: existingEntry.maskedName,
    category: existingEntry.category || fresh.category,
    visibility: foundry.utils.deepClone(existingEntry.visibility),
    recallKnowledge: {
      ...fresh.recallKnowledge,
      ...foundry.utils.deepClone(existingEntry.recallKnowledge ?? {})
    },
    lore: {
      epigraph: existingEntry.lore?.epigraph || fresh.lore.epigraph,
      epigraphAuthor: existingEntry.lore?.epigraphAuthor || fresh.lore.epigraphAuthor,
      general: existingEntry.lore?.general || fresh.lore.general,
      gmNotes: existingEntry.lore?.gmNotes || fresh.lore.gmNotes
    }
  };
}