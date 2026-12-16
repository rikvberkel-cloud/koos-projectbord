// Test: draait de plugin in Chromium met een nagebootste Obsidian-API en een kopie van de frontmatter.
// Gebruik: node test/run.cjs [pad/naar/vault.json]
// vault.json: [{ path, lines: [...], tasks: [{ line, status }] }]
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const dataFile = process.argv[2] || path.join(__dirname, 'data/vault.json');
const main = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '../styles.css'), 'utf8');
const basis = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
// Extra notes voor lead, bron en teken: lead van MOOI, een reismap met een mapnote, een werktaak met 🧳 en project 2026-D.
const note = (p, fm, taken) => {
  const lines = ['---', ...Object.entries(fm).map(([k, v]) => k + ': ' + v), '---', ''];
  const tasks = taken.map(([st, t]) => { lines.push('- [' + st + '] ' + t); return { line: lines.length - 1, status: st }; });
  return { path: p, fm, lines, tasks };
};
basis.push(
  note('04 - BEDRIJF/04.3 - Sales/Salesfunnel/Lead - REL Groep BV - MOOI.md', { type: 'lead' }, [[' ', 'Leadtaak MOOI ⏫ ➕ 2026-12-10'], ['x', 'Oude leadtaak ✅ 2026-12-01']]),
  note('05 - PERSOONLIJK/Reizen/20261218 - Reis/20261218 - Reis.md', { type: 'reis' }, [[' ', 'Reisverzekering checken ⏫ ➕ 2026-12-12']]),
  note('05 - PERSOONLIJK/Reizen/20261218 - Reis/Reis, vluchten.md', { type: 'note' }, [[' ', 'Inchecken heen ➕ 2026-12-12']]),
  note('05 - PERSOONLIJK/Reizen/20261218 - Reis/Reis, wensen.md', { type: 'note' }, [['i', 'Budget max 3000 voor alles samen'], ['?', 'Vraag aan Leen'], ['x', 'Vluchten geboekt ✅ 2026-12-10'], [' ', 'Airbnb bevestigen, zie [Advertentie](https://www.airbnb.nl/rooms/123456789012345678901234567890123456789?check_in=2026-12-22&check_out=2026-12-27&guests=4)']]),
  note('04 - BEDRIJF/04.5 - Cash/_Cash - MOCS.md', { type: 'moc' }, [[' ', 'Maandafsluiting november 🧳 ⏫ 📅 2026-12-14'], [' ', 'Iets zonder teken']]),
  note('99 - ARCHIVE/Oud.md', { type: 'note' }, [[' ', 'Gearchiveerd 🧳']]),
  note('04 - BEDRIJF/04.3 - Sales/Salesfunnel/Lead - Voice to voice - Floris.md', { type: 'lead', fase: 'Voorstel en onderhandeling', slagingskans: '65', volgende_actie: 'Reactie op de conceptofferte afwachten' }, [[' ', 'Offerte uitsturen 📅 2026-12-22']]),
  note('04 - BEDRIJF/04.3 - Sales/Salesfunnel/Lead - Common Future - Lisanne.md', { type: 'lead', fase: 'In gesprek', slagingskans: '', volgende_actie: '' }, [[' ', 'Lisanne bellen']]),
  note('04 - BEDRIJF/04.3 - Sales/Salesfunnel/Lead - NEN - Remco.md', { type: 'lead', fase: 'Leadlist', slagingskans: '20' }, []),
  note('04 - BEDRIJF/04.3 - Sales/Salesfunnel/Afgerond/Lead - Oud - Piet.md', { type: 'lead', fase: 'Geen vervolg' }, []),
  note('10 - CONTEXT & AI/10.6 - Logs geplande taken/20261215 - Run sales-acties.md', { type: 'log' }, [['?', 'K1, Doorduwen, [[Lead - Common Future - Lisanne]]: wacht op boeking. Voorstel: bellen. Antwoord:'], ['?', 'V3, [[2026-D - Klaar voor Marokko]]: de taak Inchecken heen staat open. Voorstel: af. Antwoord:'], ['?', 'K2, [[2026-D - Klaar voor Marokko]]: voorbeeld met al een antwoord. Antwoord: nee']]),
  note('10 - CONTEXT & AI/10.4 - Agents/Instructies/Koos-x.md', { type: 'instructie' }, [['?', 'V1, [[2026-D - Klaar voor Marokko]], voorbeeld. Antwoord:']]),
  note('03 - PROJECTS/01. Actief/2026-D - Klaar voor Marokko.md', { type: 'project', status: 'Actief', deadline: '2026-12-18', teken: '🧳', bron: '"[[20261218 - Reis]]"' }, []),
);
const data = JSON.stringify(basis);
const stub = fs.readFileSync(path.join(__dirname, 'stub.js'), 'utf8').replace('__DATA__', () => data);
const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
body.theme-dark{--background-primary:#1e1e1e;--background-secondary:#262626;--background-modifier-border:#363636;--background-modifier-hover:#2f2f2f;--text-normal:#dadada;--text-muted:#999;--text-faint:#666;--text-error:#fb464c;--text-warning:#e0a84a;--text-accent:#a68af9;--interactive-accent:#8b6cef;--color-green:#44cf6e;--radius-s:4px;--radius-m:8px;--font-ui-smaller:12px;--font-ui-small:13px;--font-ui-large:20px;--font-monospace:ui-monospace,Menlo,monospace;background:var(--background-primary);color:var(--text-normal);font:14px system-ui;margin:0}
button,select,input{font:inherit;color:inherit;border:1px solid #444;background:#2f2f2f;border-radius:5px;padding:4px 10px;cursor:pointer}
button.mod-cta{background:#8b6cef;color:#fff;border-color:#8b6cef}
#root{height:100vh}
${css}</style></head><body class="theme-dark"><div id="root"></div><script>${stub}
const module={exports:{}};(function(module,exports,require){${main}})(module,module.exports,window.require);
const {BordView}=module.exports.__test; window.view=new BordView({}, {}); window.view.open().then(()=>window.klaar=true).catch(e=>{window.fout=String(e.stack||e)});
</script></body></html>`;
fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'out/harness.html'), html);
const shot = n => path.join(__dirname, 'out', n + '.png');

(async () => {
  const b = await chromium.launch(); const errs = [];
  const p = await b.newPage({ viewport: { width: 1400, height: 1300 } });
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.join(__dirname, 'out/harness.html'));
  await p.waitForFunction(() => window.klaar || window.fout, null, { timeout: 5000 });
  const fout = await p.evaluate(() => window.fout); if (fout) errs.push(fout);
  const log = () => p.evaluate(() => window.log.slice());
  const regel = (naam, sleutel) => p.evaluate(([n, k]) => { const x = VAULT.find(v => v.path.includes(n)); return [x.path, x.lines.find(l => l.startsWith(k + ':'))]; }, [naam, sleutel]);

  // 1. Slepen: Thuiskantoor van Actief naar Afgerond
  const kb = await p.locator('.kpb-kaart', { hasText: 'Thuiskantoor' }).first().boundingBox();
  const db = await p.locator('.kpb-kolom[data-status="Afgerond"]').boundingBox();
  await p.mouse.move(kb.x + 30, kb.y + 10); await p.mouse.down();
  for (let i = 1; i <= 10; i++) await p.mouse.move(kb.x + 30 + (db.x + 60 - kb.x - 30) * i / 10, kb.y + 10 + (db.y + 40 - kb.y - 10) * i / 10);
  await p.screenshot({ path: shot('2-slepen') });
  await p.mouse.up(); await p.waitForTimeout(150);
  await p.screenshot({ path: shot('2-wacht') });
  console.log('1 na slepen, geschreven:', JSON.stringify(await log()));
  await p.click('button:text-is("Wegschrijven")'); await p.waitForTimeout(150);
  await p.screenshot({ path: shot('2-klaar') });
  console.log('1 na wegschrijven:', JSON.stringify(await log()));
  console.log('1 status:', JSON.stringify(await regel('Thuiskantoor', 'status')), JSON.stringify(await regel('Thuiskantoor', 'afgerond')));

  // 2. Terugzetten, ook weer met bevestigen
  await p.click('button:text-is("Terugzetten")'); await p.waitForTimeout(150);
  await p.click('button:text-is("Wegschrijven")'); await p.waitForTimeout(150);
  console.log('2 terug:', JSON.stringify(await regel('Thuiskantoor', 'status')), JSON.stringify(await regel('Thuiskantoor', 'afgerond')));

  // 3. Deadline via het paneel
  await p.fill('input[aria-label=deadline]', '2027-04-15'); await p.waitForTimeout(150);
  await p.screenshot({ path: shot('2-deadline') });
  await p.click('button:text-is("Wegschrijven")'); await p.waitForTimeout(150);
  console.log('3 deadline:', JSON.stringify(await regel('Thuiskantoor', 'deadline')));

  // 4. Klantproject naar Backlog: daar is geen map voor
  await p.locator('.kpb-kaart', { hasText: 'IBRO' }).first().click(); await p.waitForTimeout(100);
  await p.selectOption('select[aria-label=status]', 'Backlog'); await p.waitForTimeout(150);
  console.log('4 klant:', await p.locator('.kpb-melding').first().textContent());

  // 5. Business development naar Afgerond: de hele projectmap verhuist
  await p.locator('.kpb-kaart', { hasText: 'MOOI, REL' }).first().click(); await p.waitForTimeout(100);
  await p.selectOption('select[aria-label=status]', 'Afgerond'); await p.waitForTimeout(150);
  await p.screenshot({ path: shot('2-projectmap') });
  console.log('5 bd:', (await p.locator('.kpb-wacht').textContent()).slice(0, 260));
  await p.click('button:text-is("Annuleren")'); await p.waitForTimeout(100);
  console.log('5 na annuleren:', JSON.stringify((await log()).slice(-1)));

  // 6. iPhone-breedte: geen horizontaal scrollen
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(100);
  console.log('6 breedte 390:', await p.evaluate(() => document.documentElement.scrollWidth));
  await p.screenshot({ path: shot('2-iphone') });
  const tel = await p.evaluate(() => { const o = {}; for (const x of view.projecten) o[x.naam] = { open: x.open, volgende: x.volgende, uit: x.taken.map(t => t.file.basename + ': ' + t.tekst) }; return o; });
  console.log('7 2026-D:', JSON.stringify(tel['2026-D - Klaar voor Marokko']));
  console.log('7 MOOI:', JSON.stringify(tel['MOOI, REL Groep']));
  console.log('7 MOOI afgerond:', JSON.stringify(tel['MOOI-subsidie aanvraag']));
  await p.evaluate(() => { view.kies(view.projecten.find(x => x.naam.startsWith('2026-D'))); });
  await p.screenshot({ path: shot('7-paneel-2026-D') });
  // 8. Breedte 900: paneel onder het bord, Afgerond in beeld. Daarna paneel verbergen en tonen.
  await p.setViewportSize({ width: 900, height: 1300 });
  await p.evaluate(() => { view.gekozen = null; view.teken(); });
  const afg = await p.locator('.kpb-kolom[data-status="Afgerond"]').boundingBox();
  console.log('8 afgerond rechts binnen 900:', Math.round(afg.x + afg.width) <= 900);
  await p.screenshot({ path: shot('8-breedte-900') });
  await p.setViewportSize({ width: 1400, height: 1300 });
  await p.click('.kpb-paneelknop');
  console.log('8 paneel na verbergen:', await p.locator('.kpb-paneel').count(), await p.locator('.kpb-paneelknop').textContent());
  await p.locator('.kpb-kaart').first().click(); await p.waitForTimeout(100);
  console.log('8 paneel na kaart kiezen:', await p.locator('.kpb-paneel').count());
  // 9. Taak afvinken in een andere note dan het project, met diff, wegschrijven en terugzetten
  await p.evaluate(() => { view.kies(view.projecten.find(x => x.naam.startsWith('2026-D'))); });
  await p.locator('.kpb-vinkknop[aria-label*="Maandafsluiting"]').click(); await p.waitForTimeout(150);
  console.log('9 diff:', (await p.locator('.kpb-wacht').textContent()).slice(0, 300));
  await p.screenshot({ path: shot('9-afvinken') });
  await p.click('button:text-is("Wegschrijven")'); await p.waitForTimeout(200);
  const cash = () => p.evaluate(() => VAULT.find(v => v.path.includes('_Cash')).lines.find(l => l.includes('Maandafsluiting')));
  console.log('9 na wegschrijven:', await cash());
  console.log('9 2026-D open:', await p.evaluate(() => view.projecten.find(x => x.naam.startsWith('2026-D')).open));
  await p.click('button:text-is("Terugzetten")'); await p.waitForTimeout(150);
  await p.click('button:text-is("Wegschrijven")'); await p.waitForTimeout(200);
  console.log('9 na terugzetten:', await cash());
  const { afvinkRegel } = await p.evaluate(() => ({}));
  console.log('9 herhalend:', await p.evaluate(() => module.exports.__test.afvinkRegel('- [ ] Elke week 🔁 every week', '2026-12-13').fout));
  console.log('9 blok-id:', await p.evaluate(() => module.exports.__test.afvinkRegel('- [/] Iets ⏫ ^abc-1', '2026-12-13').nieuw));
  // 10. Wisselen per soort en open taken eerst in het paneel
  await p.locator('.kpb-soorten .kpb-tab', { hasText: 'Klant' }).click(); await p.waitForTimeout(100);
  console.log('10 klant kaarten:', await p.locator('.kpb-kaart').allTextContents().then(x => x.map(t => t.slice(0, 25))));
  console.log('10 knoppen:', await p.locator('.kpb-soorten .kpb-tab').allTextContents());
  await p.locator('.kpb-tab', { hasText: 'Lijst' }).click(); await p.waitForTimeout(100);
  console.log('10 lijst rijen:', await p.locator('.kpb-tabel tbody tr').count());
  await p.locator('.kpb-soorten .kpb-tab', { hasText: 'Alle' }).click(); await p.locator('.kpb-tab', { hasText: 'Bord' }).click();
  await p.evaluate(() => { view.kies(view.projecten.find(x => x.naam.startsWith('MOOI, REL'))); });
  console.log('10 paneel volgorde:', await p.locator('.kpb-taken li').allTextContents());
  await p.screenshot({ path: shot('10-soorten') });

  // 11. Versie 0.8: status uit de regel, alleen echte taken, rij met meerdere taken, bewerken
  await p.setViewportSize({ width: 1400, height: 900 });
  const kies2026D = () => p.evaluate(() => { view.kies(view.projecten.find(x => x.naam.startsWith('2026-D'))); });
  const regelMet = s => p.evaluate(s => { for (const v of VAULT) { const l = v.lines.find(l => l.includes(s)); if (l) return l; } return null; }, s);
  await kies2026D(); await p.waitForTimeout(100);
  const openTeksten = () => p.locator('.kpb-takenblok > ul.kpb-taken > li').allTextContents();
  console.log('11a open voor:', JSON.stringify(await openTeksten()));
  console.log('11a klaar-kop:', await p.locator('.kpb-klaarlijst summary').textContent().catch(() => null));
  console.log('11a overig:', await p.locator('.kpb-overig').textContent().catch(() => null));
  console.log('11a info zichtbaar:', await p.locator('.kpb-paneel', { hasText: 'Budget max' }).count());
  const pn = await p.evaluate(() => { const e = document.querySelector('.kpb-paneel'); return [e.scrollWidth, e.clientWidth]; });
  console.log('11b geen uitloop rechts:', pn[0] <= pn[1], JSON.stringify(pn));
  await p.screenshot({ path: shot('11-paneel') });
  // Twee taken achter elkaar afvinken: vinkjes blijven klikbaar
  await p.locator('.kpb-vinkknop[aria-label*="Maandafsluiting"]').click(); await p.waitForTimeout(80);
  await p.locator('.kpb-vinkknop[aria-label*="Inchecken heen"]').click(); await p.waitForTimeout(80);
  console.log('11c rij:', (await p.locator('.kpb-rijblok').textContent()).slice(0, 200));
  console.log('11c vinkjes uit:', await p.locator('.kpb-vinkknop:disabled').count());
  await p.screenshot({ path: shot('11-rij') });
  // Nog een keer op dezelfde: haalt hem uit de rij
  await p.locator('.kpb-vinkknop[aria-label*="Inchecken heen"]').click(); await p.waitForTimeout(80);
  console.log('11c na tweede klik:', await p.locator('.kpb-rijlijst li').count());
  await p.locator('.kpb-vinkknop[aria-label*="Inchecken heen"]').click(); await p.waitForTimeout(80);
  await p.click('.kpb-rijblok button.mod-cta'); await p.waitForTimeout(200);
  console.log('11d na wegschrijven:', await regelMet('Maandafsluiting'), '|', await regelMet('Inchecken heen'));
  console.log('11d open na (cache loopt achter):', JSON.stringify(await openTeksten()));
  console.log('11d 2026-D open:', await p.evaluate(() => view.projecten.find(x => x.naam.startsWith('2026-D')).open));
  await p.click('button:text-is("Terugzetten")'); await p.waitForTimeout(80);
  await p.click('.kpb-rijblok button.mod-cta'); await p.waitForTimeout(200);
  console.log('11e terug:', await regelMet('Maandafsluiting'), '|', await regelMet('Inchecken heen'));
  // Bewerken: tekst, datum en prio
  await p.locator('.kpb-taaktekst', { hasText: 'Inchecken heen' }).click(); await p.waitForTimeout(80);
  await p.fill('.kpb-bewerk textarea', 'Inchecken heenvlucht HV5753');
  await p.fill('.kpb-bewerk input[type=date]', '2026-12-17');
  await p.selectOption('.kpb-bewerk select', '⏫');
  await p.screenshot({ path: shot('11-bewerk') });
  await p.click('button:text-is("Klaarzetten")'); await p.waitForTimeout(80);
  console.log('11f rij:', (await p.locator('.kpb-rijblok').textContent()).slice(0, 160));
  await p.click('.kpb-rijblok button.mod-cta'); await p.waitForTimeout(200);
  console.log('11f regel:', await regelMet('Inchecken heenvlucht'));
  // Prio weg en datum weg, met Enter
  await p.locator('.kpb-taaktekst', { hasText: 'Inchecken heenvlucht' }).click(); await p.waitForTimeout(80);
  await p.fill('.kpb-bewerk input[type=date]', '');
  await p.selectOption('.kpb-bewerk select', '');
  await p.focus('.kpb-bewerk textarea'); await p.keyboard.press('Enter'); await p.waitForTimeout(80);
  await p.click('.kpb-rijblok button.mod-cta'); await p.waitForTimeout(200);
  console.log('11g regel:', await regelMet('Inchecken heenvlucht'));
  // Scrollstand van het paneel blijft bij een klik
  await p.setViewportSize({ width: 1400, height: 420 }); await p.waitForTimeout(80);
  await p.evaluate(() => { document.querySelector('.kpb-paneel').scrollTop = 120; });
  await p.locator('.kpb-vinkknop[aria-label*="Airbnb"]').click(); await p.waitForTimeout(80);
  console.log('11h scroll na klik:', await p.evaluate(() => document.querySelector('.kpb-paneel').scrollTop));
  await p.click('button:text-is("Alles annuleren")');
  const T = await p.evaluate(() => { const t = module.exports.__test; return [
    t.bouwRegel('\t- [ ] Stucloper weghalen 🧳 ➕ 2026-12-13 ^ab1', { prio: '🔺', datum: '2026-12-20' }),
    t.bouwRegel('- [ ] Iets ⏫ 📅 2026-12-14 ➕ 2026-12-01', { prio: '', datum: '2026-12-30', tekst: 'Iets anders' }),
    t.heropenRegel('- [x] Klaar ✅ 2026-12-16'),
    t.takenUitTekst('---\na: - [ ] nee\n---\n- [ ] ja\n```\n- [ ] code\n```\n1. [x] genummerd').map(x => x.status + x.regel).join(','),
    t.taakTekst('- [ ] Zie [Advertentie](https://x.nl/a(b)c) en [[Note|alias]] 📅 2026-01-01') ]; });
  console.log('11i regels:', JSON.stringify(T));

  // 12. Versie 1.0: funnel, voorstellen en voorstel uitvoeren
  await p.setViewportSize({ width: 1500, height: 1000 });
  const pad = s => p.evaluate(s => { const x = VAULT.find(v => v.path.includes(s)); return x && x.path; }, s);
  await p.locator('.kpb-tab', { hasText: 'Funnel' }).click(); await p.waitForTimeout(100);
  console.log('12a kolommen:', JSON.stringify(await p.locator('.kpb-funnel .kpb-kolomkop').allTextContents()));
  console.log('12a soorten verborgen:', await p.locator('.kpb-soorten.is-verborgen').count());
  await p.screenshot({ path: shot('12-funnel') });
  // Slepen naar Geen vervolg: fase en verhuizen naar Afgerond
  const lk = await p.locator('.kpb-kaart', { hasText: 'NEN - Remco' }).boundingBox();
  const fb = await p.locator('.kpb-funnel').boundingBox();
  await p.mouse.move(lk.x + 20, lk.y + 10); await p.mouse.down();
  await p.mouse.move(lk.x + 40, lk.y + 20);
  for (let i = 0; i < 40; i++) await p.mouse.move(fb.x + fb.width - 20, 300 + (i % 2));
  const gv = await p.locator('.kpb-kolom[data-status="Geen vervolg"]').boundingBox();
  await p.mouse.move(gv.x + 40, gv.y + 30); await p.mouse.move(gv.x + 42, gv.y + 32);
  await p.screenshot({ path: shot('12-sleep') });
  await p.mouse.up(); await p.waitForTimeout(150);
  console.log('12b melding', await p.locator('.kpb-melding').count());
  console.log('12b wacht:', (await p.locator('.kpb-wacht').first().textContent()).slice(0, 220));
  await p.click('.kpb-wacht button.mod-cta'); await p.waitForTimeout(200);
  console.log('12b na:', await pad('NEN - Remco'), JSON.stringify(await regel('NEN - Remco', 'fase')));
  await p.click('button:text-is("Terugzetten")'); await p.waitForTimeout(100);
  await p.click('.kpb-wacht button.mod-cta'); await p.waitForTimeout(200);
  console.log('12b terug:', await pad('NEN - Remco'), JSON.stringify(await regel('NEN - Remco', 'fase')));
  // Slagingskans
  await p.evaluate(() => { view.kies(view.leads.find(x => x.naam.includes('Lisanne'))); });
  await p.fill('input[aria-label=slagingskans]', '40'); await p.locator('input[aria-label=slagingskans]').dispatchEvent('change'); await p.waitForTimeout(150);
  await p.click('.kpb-wacht button.mod-cta'); await p.waitForTimeout(200);
  console.log('12c kans:', JSON.stringify(await regel('Lisanne', 'slagingskans')));
  // Voorstellen bij de lead: ja
  console.log('12d voorstellen lead:', await p.locator('.kpb-vlijst > li').count());
  await p.locator('.kpb-vknoppen button', { hasText: /^Ja$/ }).first().click(); await p.waitForTimeout(80);
  console.log('12d rij:', (await p.locator('.kpb-rijblok').textContent()).slice(0, 140));
  await p.click('.kpb-rijblok button.mod-cta'); await p.waitForTimeout(200);
  const log12 = () => p.evaluate(() => VAULT.find(v => v.path.includes('Run sales-acties')).lines.filter(l => l.startsWith('- [')));
  console.log('12d regels:', JSON.stringify(await log12()));
  // 2026-D: alleen het echte open voorstel, niet het voorbeeld uit Instructies en niet het beantwoorde
  await p.locator('.kpb-tab', { hasText: 'Bord' }).click();
  await kies2026D(); await p.waitForTimeout(100);
  console.log('12e voorstellen 2026-D:', await p.locator('.kpb-vlijst > li').count(), (await p.locator('.kpb-kaart.is-gekozen').textContent()).includes('1 voorstel'));
  // Ja, hier uitvoeren: zonder wijziging eerst een melding, dan taak afvinken en samen wegschrijven
  await p.click('button:text-is("Ja, hier uitvoeren")'); await p.waitForTimeout(80);
  await p.click('.kpb-rijblok button.mod-cta'); await p.waitForTimeout(80);
  console.log('12e zonder wijziging:', await p.locator('.kpb-melding').first().textContent());
  await p.locator('.kpb-vinkknop[aria-label*="Inchecken heen"]').click(); await p.waitForTimeout(80);
  await p.screenshot({ path: shot('12-koppel') });
  await p.click('.kpb-rijblok button.mod-cta'); await p.waitForTimeout(250);
  console.log('12e regels:', JSON.stringify(await log12()), '|', await regelMet('Inchecken heen'));
  console.log('12e voorstellen na:', await p.locator('.kpb-vlijst > li').count());
  await p.screenshot({ path: shot('12-na-koppel') });
  // Terugzetten zet ook het voorstel terug
  await p.click('button:text-is("Terugzetten")'); await p.waitForTimeout(80);
  await p.click('.kpb-rijblok button.mod-cta'); await p.waitForTimeout(250);
  console.log('12f terug:', JSON.stringify(await log12()), '|', await regelMet('Inchecken heen'));
  // Nee met reden
  await p.click('.kpb-vknoppen button:text-is("Nee")'); await p.waitForTimeout(80);
  await p.fill('.kpb-voorstellen textarea', 'timing'); await p.keyboard.press('Enter'); await p.waitForTimeout(80);
  await p.click('.kpb-rijblok button.mod-cta'); await p.waitForTimeout(200);
  console.log('12g nee:', JSON.stringify((await log12())[1]));
  const T2 = await p.evaluate(() => { const t = module.exports.__test; return [t.leadPlan('04 - BEDRIJF/04.3 - Sales/Salesfunnel/Lead - A.md', 'Geen vervolg'), t.leadPlan('04 - BEDRIJF/04.3 - Sales/Salesfunnel/Afgerond/Lead - A.md', 'Benaderd'), t.leadPlan('04 - BEDRIJF/04.3 - Sales/Salesfunnel/Lead - A.md', 'Benaderd')]; });
  console.log('12h leadPlan:', JSON.stringify(T2));
  console.log('fouten', errs);
  await b.close();
})();
