// Test: draait de plugin in Chromium met een nagebootste Obsidian-API en echte frontmatter.
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const dataFile = process.argv[2] || path.join(__dirname, 'data/vault.json');
const main = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '../styles.css'), 'utf8');
const data = fs.readFileSync(dataFile, 'utf8');
const stub = `
const VAULT = ${data};
class Events { constructor(){this.h={}} on(n,f){(this.h[n]=this.h[n]||[]).push(f);return {n,f}} trigger(n,...a){(this.h[n]||[]).forEach(f=>f(...a))} }
HTMLElement.prototype.addClass=function(c){this.classList.add(c)};
HTMLElement.prototype.empty=function(){this.innerHTML=''};
class TFile{constructor(p){this.path=p;this.basename=p.split('/').pop().replace(/\\.md$/,'')}}
const files = VAULT.map(x=>new TFile(x.path));
const fmFix = fm => { const o={}; for (const [k,v] of Object.entries(fm)) { o[k] = /^\\[.*\\]$/.test(v) && !/^\\[\\[/.test(v) ? v.slice(1,-1).split(',').map(s=>s.trim()) : v; } return o; };
window.opened=[];
const app = {
  vault: Object.assign(new Events(), {
    getMarkdownFiles: () => files,
    cachedRead: async f => VAULT.find(v=>v.path===f.path).lines.join('\\n'),
  }),
  metadataCache: Object.assign(new Events(), {
    getFileCache: f => { const x=VAULT.find(v=>v.path===f.path); return { frontmatter: fmFix(x.fm), listItems: x.tasks.map(t=>({task:t.status, position:{start:{line:t.line}}})) }; },
  }),
  workspace: { getLeaf: () => ({ openFile: f => window.opened.push(f.path) }) },
};
class ItemView { constructor(leaf){this.leaf=leaf;this.app=app;this.contentEl=document.getElementById('root')} registerEvent(){} }
class Plugin {}
window.require = n => { if (n==='obsidian') return { Plugin, ItemView, TFile }; throw new Error(n); };
`;
const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
body.theme-dark{--background-primary:#1e1e1e;--background-secondary:#262626;--background-modifier-border:#363636;--background-modifier-hover:#2f2f2f;--text-normal:#dadada;--text-muted:#999;--text-faint:#666;--text-error:#fb464c;--text-warning:#e0a84a;--interactive-accent:#8b6cef;--text-accent:#a68af9;--radius-s:4px;--radius-m:8px;--font-ui-smaller:12px;--font-ui-small:13px;--font-ui-large:20px;background:var(--background-primary);color:var(--text-normal);font:14px system-ui;margin:0}
button{font:inherit;color:inherit;border:1px solid #444;background:#2f2f2f;border-radius:5px;padding:4px 10px;cursor:pointer}
#root{height:100vh}
${css}</style></head><body class="theme-dark"><div id="root"></div><script>${stub}
const module={exports:{}};(function(module,exports,require){${main}})(module,module.exports,window.require);
const {BordView}=module.exports.__test; window.view=new BordView({}, {}); window.view.onOpen().then(()=>window.klaar=true).catch(e=>{window.fout=String(e.stack||e)});
</script></body></html>`;
fs.writeFileSync(path.join(__dirname, 'out/harness.html'), html);
(async () => {
  const b = await chromium.launch(); const errs = [];
  for (const [w, h, naam] of [[1400, 900, 'desktop'], [390, 844, 'iphone']]) {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    p.on('pageerror', e => errs.push(e.message));
    await p.goto('file://' + path.join(__dirname, 'out/harness.html'));
    await p.waitForFunction(() => window.klaar || window.fout, null, { timeout: 5000 });
    const fout = await p.evaluate(() => window.fout); if (fout) errs.push(fout);
    const stats = await p.evaluate(() => ({ kolommen: [...document.querySelectorAll('.kpb-kolomkop')].map(k => k.textContent), kaarten: document.querySelectorAll('.kpb-kaart').length, voorbeeld: document.querySelector('.kpb-kaart')?.innerText }));
    console.log(naam, JSON.stringify(stats));
    await p.screenshot({ path: path.join(__dirname, `out/${naam}-bord.png`) });
    await p.click('.kpb-kaart'); await p.screenshot({ path: path.join(__dirname, `out/${naam}-paneel.png`), fullPage: naam === 'iphone' });
    await p.click('.kpb-tab:nth-child(2)'); await p.screenshot({ path: path.join(__dirname, `out/${naam}-lijst.png`) });
    await p.dblclick('.kpb-link').catch(() => {});
    console.log('fullwidth', await p.evaluate(() => document.documentElement.scrollWidth));
    await p.close();
  }
  console.log('fouten', errs);
  await b.close();
})();
