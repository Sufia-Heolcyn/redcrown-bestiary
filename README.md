# Redcrown Bestiary

A dark-fantasy, lightweight Bestiary and Recall Knowledge companion module for **Foundry VTT v14 (14.371)** and **Pathfinder Second Edition (PF2e)**.

## Features

- **GM & Player Views (Zero-Leak Sync):** Players only ever receive sanitized data for discovered creatures, revealed identity fields, unlocked stat blocks, and unredacted abilities. GMs can toggle seamlessly between **GM View** and **Player Preview**.
- **Lightweight Actor Snapshots:** Import any PF2e NPC via the NPC sheet header button, Actor Directory context menu, or drag-and-drop directly onto the Bestiary window. Entries are stored as compact JSON snapshots with optional one-click re-sync from the source Actor.
- **3-Column Ledger Layout:**
  - **Left Column:** Collapsible creature category accordions with portrait thumbnails and unlock progress.
  - **Middle Column:** Creature name/traits, vignette portrait showcase, **Block 1 (Armor & Vitals)**, **Block 2 (Weakness & Resistance)**, and GM Recall Knowledge chat buttons.
  - **Right Column:** Two tabs — **Statistics (Blocks 3–8)** and **Lore** (Epigraph quote, General Lore, and GM Private Notes).
- **"Identifying Threats" Recall Knowledge Rules:**
  - Uses *Pathfinder GM Core* standard DC by Level with **no rarity increase** and **no progressive DC escalation**.
  - Applies maximum base DC caps by rarity before Lore adjustments: **Common 27**, **Uncommon 34**, **Rare 40**, **Unique uncapped**.
  - Applies **Unspecific Lore (-2)** and **Specific Lore (-5)** reductions after the cap.
  - Posts stylized chat roll prompts with PF2e secret `@Check` buttons and a built-in Lore picker dialog for players.
- **Granular Spoiler Redaction:** Even after unlocking a block, GMs can click the eye icon on individual weaknesses, resistances, immunities, skills, strikes, actions, reactions, passives, or spells to withhold phase-2 mechanics or plot spoilers.

## Installation (Manifest URL)

1. Open Foundry VTT and go to **Add-on Modules** → **Install Module**.
2. Paste the following Manifest URL at the bottom of the installer window:

    https://github.com/Sufia-Heolcyn/redcrown-bestiary/releases/latest/download/module.json

3. Click **Install**, then enable **Redcrown Bestiary** inside your PF2e world's **Manage Modules** menu.

## Quick Macro API

To open the Redcrown Bestiary window from a script macro:

    game.modules.get("redcrown-bestiary").api.open();

## License

<<<<<<< HEAD
This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details.
=======
This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details.
>>>>>>> 6852aaf2c999e3411b33e468e8222ff8718bfe5a
