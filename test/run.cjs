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
  note('04 - BEDRIJF/04.5 - Cash/_Cash - MOCS.md', { type: 'moc' }, [[' ', 'Maandafsluiting november 🧳 ⏫ 📅 2026-12-14'], [' ', 'Iets zonder teken']]),
  note('99 - ARCHIVE/Oud.md', { type: 'note' }, [[' ', 'Gearchiveerd 🧳']]),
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
  console.log('fouten', errs);
  await b.close();
})();
