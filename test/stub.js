// Nagebootste Obsidian-API voor test/run.cjs. Werkt op een kopie in het geheugen.
const VAULT = __DATA__;
class Events { constructor() { this.h = {}; } on(n, f) { (this.h[n] = this.h[n] || []).push(f); return { n, f }; } }
HTMLElement.prototype.addClass = function (c) { this.classList.add(c); };
HTMLElement.prototype.empty = function () { this.innerHTML = ''; };
class TFile { constructor(p) { this.zet(p); } zet(p) { this.path = p; this.name = p.split('/').pop(); this.basename = this.name.replace(/\.md$/, ''); } }
class TFolder {
  constructor(p) { this.path = p; this.name = p.split('/').pop(); }
  get children() {
    const pre = this.path ? this.path + '/' : '', namen = new Set(), uit = [];
    for (const x of VAULT) {
      if (!x.path.startsWith(pre)) continue;
      const rest = x.path.slice(pre.length).split('/');
      if (rest.length > 1 && !namen.has(rest[0])) { namen.add(rest[0]); uit.push(new TFolder(pre + rest[0])); }
    }
    return uit;
  }
}
VAULT.forEach(x => { x.f = new TFile(x.path); });
window.VAULT = VAULT; window.log = [];
const fmVan = x => {
  const L = x.lines, e = L.indexOf('---', 1), o = {};
  for (let i = 1; i < e; i++) {
    const m = L[i].match(/^([a-z_]+):\s*(.*)$/);
    if (!m) continue;
    const v = m[2].trim().replace(/^"|"$/g, '');
    o[m[1]] = /^\[.*\]$/.test(v) && !/^\[\[/.test(v) ? v.slice(1, -1).split(',').map(s => s.trim()) : v;
  }
  return o;
};
const vind = f => VAULT.find(v => v.f === f);
const app = {
  vault: Object.assign(new Events(), {
    getMarkdownFiles: () => VAULT.map(x => x.f),
    cachedRead: async f => vind(f).lines.join('\n'),
    read: async f => vind(f).lines.join('\n'),
    process: async (f, fn) => { const x = vind(f); x.lines = fn(x.lines.join('\n')).split('\n'); log.push('process ' + f.path); },
    getAbstractFileByPath: p => {
      const x = VAULT.find(v => v.path === p); if (x) return x.f;
      return VAULT.some(v => v.path.startsWith(p + '/')) ? new TFolder(p) : null;
    },
  }),
  metadataCache: Object.assign(new Events(), {
    getFirstLinkpathDest: lp => { const x = VAULT.find(v => v.f.basename === lp); return x ? x.f : null; },
    getFileCache: f => { const x = vind(f); return { frontmatter: fmVan(x), // Zoals Obsidian na het wegschrijven soms doet: de status in de cache loopt achter op de regel.
    listItems: x.tasks.map(t => ({ task: t.status, position: { start: { line: t.line } } })) }; },
  }),
  fileManager: {
    // Zoals Obsidian: herschrijft de frontmatter. Een datumstring krijgt hier bewust aanhalingstekens, om de reparatie te testen.
    processFrontMatter: async (f, fn) => {
      const x = vind(f), L = x.lines, e = L.indexOf('---', 1), fm = fmVan(x); fn(fm);
      for (const k of Object.keys(fmVan(x))) if (!(k in fm)) { const i = L.slice(1, L.indexOf('---', 1)).findIndex(l => l.startsWith(k + ':')); if (i >= 0) L.splice(i + 1, 1); }
      for (const [k, v] of Object.entries(fm)) {
        const r = k + ':' + (v == null ? '' : ' ' + (Array.isArray(v) ? '[' + v.join(', ') + ']' : /^\d{4}-\d{2}-\d{2}$/.test(v) ? "'" + v + "'" : v));
        const i = L.slice(1, e).findIndex(l => l.startsWith(k + ':'));
        if (i >= 0) L[i + 1] = r; else L.splice(L.indexOf('---', 1), 0, r);
      }
      log.push('processFrontMatter ' + f.path);
    },
    renameFile: async (item, naar) => {
      const van = item.path;
      for (const x of VAULT) if (x.path === van || x.path.startsWith(van + '/')) { x.path = naar + x.path.slice(van.length); x.f.zet(x.path); }
      log.push('rename ' + van + ' -> ' + naar);
    },
  },
  workspace: { getLeaf: () => ({ openFile: f => log.push('open ' + f.path) }) },
};
class ItemView { constructor(leaf) { this.leaf = leaf; this.app = app; this.contentEl = document.getElementById('root'); } registerEvent() {} async open() { return this.onOpen(); } }
class Plugin {}
class Notice { constructor(t) { log.push('notice ' + t); } }
const Platform = { isMobile: false };
window.require = n => { if (n === 'obsidian') return { Plugin, ItemView, TFile, TFolder, Notice, Platform }; throw new Error(n); };
