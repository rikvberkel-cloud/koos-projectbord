# Koos projectbord

Obsidian-plugin voor de eigen kluis van Rik van Berkel: een tabblad met projecten als bord en als lijst, en een paneel met de eigenschappen en taken van de gekozen note.

Versie 1.0 wijzigt status en deadline, vinkt taken af en bewerkt ze, beantwoordt voorstellen en toont de leads als funnel. Elke wijziging toont eerst de diff en schrijft pas na een klik op Wegschrijven. Een nieuwe status verplaatst ook de note, of bij een projectmap de hele map, naar de statusmap met die naam. Is er geen map voor die status, dan verandert er niets.

## Wat hij leest

Notes met `type: project` op drie plekken, herkend aan de map op naam:

- Eigen projecten: `- PROJECTS/`
- Klantprojecten: `- Klantprojecten/`
- Business development: `Sales/Business development/`

Archive telt niet mee. Kolommen: Backlog, Actief en Afgerond.

## Wisselen per soort

Bovenaan staan de knoppen Alle, Eigen, Klant en Business dev., met het aantal projecten. Bord en lijst tonen dan alleen die soort. De keuze blijft staan zolang Obsidian open is.

## Paneel

Het paneel toont eerst de taken en daaronder de eigenschappen. Alleen echte taken staan erin: open `[ ]` en bezig `[/]`, en ingeklapt onder Klaar de afgevinkte `[x]` en vervallen `[-]`. Notities `[i]`, vragen `[?]` en antwoorden `[y]` blijven in de note; het paneel noemt alleen hoeveel het er zijn. De status van een taak komt uit de regel zelf, niet uit de metadata-cache van Obsidian, die na het wegschrijven even kan achterlopen. Een Markdown-link toont alleen zijn tekst, en lange regels breken af binnen het paneel. Het paneel en het bord houden hun scrollstand bij een klik.

## Funnel

De tab Funnel toont alle notes met `type: lead` in Salesfunnel, ook in de submap Afgerond, met `fase` als kolommen: Leadlist, Leadlist prio, Benaderd, In gesprek, Voorstel en onderhandeling, Offerte gestuurd, Gewonnen en Geen vervolg. Een andere fase krijgt een eigen kolom achteraan. Binnen een kolom staat de hoogste `slagingskans` bovenaan, leeg onderaan. Geen vervolg is ingeklapt. Een kaart toont de kans, de organisatie, de open taken en `volgende_actie`.

Slepen naar een andere kolom zet alleen `fase`. Naar Geen vervolg gaat de note naar de submap Afgerond, terug uit Geen vervolg weer naar Salesfunnel. In het paneel kies je de fase en de slagingskans. Alles met de diff vooraf en Wegschrijven. Bij slepen naar de rand schuift de funnel mee.

## Voorstellen

Een open voorstel is een regel `- [?] ... Antwoord:` zonder antwoord, ergens in de kluis buiten Archive, de instructies en hulpnotes van agents en de System rules. Het hoort bij elke project- of leadnote waar het naar linkt, en bij de note waar het in staat. De kaart toont het aantal, het paneel de voorstellen zelf, met vier knoppen:

- **Ja, hier uitvoeren.** Je zet in het paneel zelf de wijziging klaar: een taak afvinken of bewerken, of status, deadline of fase. Bij Wegschrijven gaat eerst de wijziging weg en daarna krijgt het voorstel `[y]` en `Antwoord: ja, in het projectbord. Uitgevoerd YYYY-MM-DD door projectbord: <wat>`. Lukt de wijziging niet helemaal, dan blijft het voorstel open. Agents slaan een regel met `Uitgevoerd` over, zoals ze al deden bij k-vragen-beantwoorden.
- **Ja.** Het voorstel krijgt `[y]`, de agent die het voorstelde voert het uit.
- **Nee.** `[n]`, met een reden achter `Antwoord:` als je die invult.
- **Antwoord.** Je eigen tekst achter `Antwoord:`, het vakje blijft `?`.

Ook deze antwoorden staan eerst klaar en gaan pas weg met Wegschrijven. Terugzetten zet ook het voorstel terug.

## Afgerond

Wegschrijven naar Afgerond zet `afgerond` op de datum van die dag, als `YYYY-MM-DD`. Terugzetten uit Afgerond haalt `afgerond` weer weg. De kolom Afgerond toont de laatste 30 dagen, gemeten aan `afgerond`. Een ouder project zonder dat veld telt met `updated`.

## Taken tellen

Een kaart toont het aantal open taken en de eerstvolgende taak. Hij telt, in deze volgorde:

1. De projectnote zelf, en bij een projectmap de andere notes in die map.
2. De note uit `lead`, behalve bij een project in Afgerond.
3. De note of map uit `bron`.
4. Bij `teken`, zoals 🧳: elke open taak met dat teken in de kluis, behalve Archive.

## Taken afvinken

In het paneel heeft elke taak een vakje. Een klik op een open taak zet afvinken klaar: `[x]` en `✅` met de datum van vandaag, in het formaat van de Tasks-plugin, vóór een blokverwijzing `^id`. Een klik op een afgevinkte taak zet hem terug naar open. Een herhalende taak met 🔁 vink je af in de note zelf, want alleen Tasks maakt de volgende keer aan.

## Taken bewerken

Een klik op de tekst van een taak opent een klein formulier: tekst, datum 📅 en prio (🔺 ⏫ 🔼 🔽 ⏬). Enter of Klaarzetten zet de wijziging klaar, Esc annuleert. De rest van de regel, zoals ➕, ✅, het teken van een project en `^id`, blijft precies staan.

## Klaarzetten en wegschrijven

Wijzigingen aan taken komen samen in één blok bovenaan het paneel, dat bij scrollen blijft staan. Je kunt dus meerdere taken achter elkaar afvinken of bewerken. Per taak staat in gewone woorden wat er verandert; Toon regels laat de oude en de nieuwe regel zien. Een × haalt één wijziging weg, een tweede klik op hetzelfde vakje ook. Pas Wegschrijven verandert de notes, per note in één keer, en per regel alleen als hij nog precies zo staat. Terugzetten zet alle wijzigingen van de laatste keer weer klaar, ook weer met Wegschrijven.

## Installeren

Zet `main.js`, `manifest.json` en `styles.css` in `.obsidian/plugins/koos-projectbord/` van de kluis en zet de plugin aan onder Instellingen, Community plugins. Open het bord met het pictogram in de linkerbalk, de opdracht "Projectbord openen", een link `[Projectbord](obsidian://koos-projectbord)` in een note, of een codeblok met de taal `projectbord`, dat een knop toont. Lukt openen niet, dan staat de fout in het tabblad en in `data.json` van de plugin.

## Testen

1. `node test/run.cjs pad/naar/vault.json` draait de plugin in Chromium met een nagebootste Obsidian-API uit `test/stub.js`, en speelt slepen, wegschrijven, terugzetten, een deadline, een projectmap, het afvinken en bewerken van taken en de rij met meerdere taken na. De nagebootste metadata-cache loopt bewust achter op de regels, zoals Obsidian na het wegschrijven soms doet. Het JSON-bestand bevat per project het pad, de frontmatter, de regels en de taken. Testdata staat niet in de repo. Dit vangt rekenfouten, geen fouten in de levenscyclus van Obsidian.
2. Na elke nieuwe versie: het bord openen in de echte Obsidian op de Mac, via computer use, en kijken of het bord tekent. Pas daarna is een versie klaar.

## Bouwvolgorde

1. Alleen lezen: bord, lijst en paneel. Klaar in 0.1.
2. Status en deadline wijzigen, met diff en Wegschrijven, en verplaatsen naar de map. Klaar in 0.2, met `afgerond` in 0.5.
3. Taken afvinken in het formaat van de Tasks-plugin. Klaar in 0.6.
4. Voorstellen uit Command center goedkeuren en uitvoeren.
5. Funnelbord met `fase` als kolommen, en de overstap van het Kanban-bord.
