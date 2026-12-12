# Koos projectbord

Obsidian-plugin voor de eigen kluis van Rik van Berkel: een tabblad met projecten als bord en als lijst, en een paneel met de eigenschappen en taken van de gekozen note.

Versie 0.1 leest alleen. Hij schrijft niets naar de kluis.

## Wat hij leest

Notes met `type: project` op drie plekken, herkend aan de map op naam:

- Eigen projecten: `- PROJECTS/`
- Klantprojecten: `- Klantprojecten/`
- Business development: `Sales/Business development/`

Archive telt niet mee. Kolommen: Backlog, Actief en Afgerond. Afgerond toont de laatste 30 dagen, gemeten aan `updated`.

## Installeren

Zet `main.js`, `manifest.json` en `styles.css` in `.obsidian/plugins/koos-projectbord/` van de kluis en zet de plugin aan onder Instellingen, Community plugins. Open het bord met het pictogram in de linkerbalk of de opdracht "Projectbord openen".

## Testen

`node test/run.cjs pad/naar/vault.json` draait de plugin in Chromium met een nagebootste Obsidian-API. Het JSON-bestand bevat per project het pad, de frontmatter, de regels en de taken. Testdata staat niet in de repo.

## Bouwvolgorde

1. Alleen lezen: bord, lijst en paneel. Deze versie.
2. Status en deadline wijzigen, met diff en Wegschrijven, en verplaatsen naar de map.
3. Taken afvinken in het formaat van de Tasks-plugin.
4. Voorstellen uit Command center goedkeuren en uitvoeren.
5. Funnelbord met `fase` als kolommen, en de overstap van het Kanban-bord.
