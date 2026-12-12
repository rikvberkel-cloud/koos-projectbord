// Test: draait de plugin in Chromium met een nagebootste Obsidian-API en een kopie van de frontmatter.
// Gebruik: node test/run.cjs [pad/naar/vault.json]
// vault.json: [{ path, lines: [...], tasks: [{ line, status }] }]
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const dataFile = process.argv[2] || path.join(__dirname, 'data/vault.json');
const main = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '../styles.css'), 'utf8');
const data = fs.readFileSync(dataFile, 'utf8');
const stub = fs.readFileSync(path.join(__dirname, 'stub.js'), 'utf8').replace('__DATA__', () => data);
const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
body.theme-dark{--background-primary:#1e1e1e;--background-secondary:#262626;--background-modifier-border:#363636;--background-modifier-hover:#2f2f2f;--text-normal:#dadada;--text-muted:#999;--text-faint:#666;--text-error:#fb464c;--text-warning:#e0a84a;--text-accent:#a68af9;--interactive-accent:#8b6cef;--color-green:#44cf6e;--radius-s:4px;--radius-m:8px;--font-ui-smaller:12px;--font-ui-small:13px;--font-ui-large:20px;--font-monospace:ui-monospace,Menlo,monospace;background:var(--background-primary);color:var(--text-normal);font:14px system-ui;margin:0}
button,select,input{font:inherit;color:inherit;border:1px solid #444;background:#2f2f2f;border-radius:5px;padding:4px 10px;cursor:pointer}
button.mod-cta{background:#8b6cef;color:#fff;border-color:#8b6cef}
#root{height:100vh}
${css}</style></head><body class="theme-dark"><div id="root"></div><script>${stub}
const module={exports:{}};(function(module,exports,require){${main}})(module,module.exports,window.require);
const {BordView}=module.exports.__test; window.view=new BordView({}, {}); window.view.onOpen().then(()=>window.klaar=true).catch(e=>{window.fout=String(e.stack||e)});
</script></body></html>`;
fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'out/harness.html'), html);
const shot = n => path.join(__dirname, 'out', n + '.png');

(async () => {
  const b = await chromium.launch(); const errs = [];
  const p = await b.newPage({ viewport: { width: 1400, height: 900 } });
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
  console.log('1 status:', JSON.stringify(await regel('Thuiskantoor', 'status')));

  // 2. Terugzetten, ook weer met bevestigen
  await p.click('button:text-is("Terugzetten")'); await p.waitForTimeout(150);
  await p.click('button:text-is("Wegschrijven")'); await p.waitForTimeout(150);
  console.log('2 terug:', JSON.stringify(await regel('Thuiskantoor', 'status')));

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
  console.log('fouten', errs);
  await b.close();
})();
