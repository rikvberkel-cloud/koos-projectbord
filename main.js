/* Koos projectbord, versie 0.1: alleen lezen.
   Leest projecten uit de metadata-cache en toont ze als bord, lijst en paneel.
   Schrijft niets naar de kluis. */
"use strict";
const { Plugin, ItemView, TFile } = require("obsidian");

const VIEW = "koos-projectbord";
const KOLOMMEN = ["Backlog", "Actief", "Afgerond"];
const AFGEROND_DAGEN = 30;

/* De soort volgt uit de map, net als de taakquery in _Projecten - MOCS. Op naam, niet op nummer. */
function soortVan(pad) {
  if (/ARCHIVE\//i.test(pad)) return null;
  if (/Sales\/Business development\//.test(pad)) return "Business development";
  if (/- Klantprojecten\//.test(pad)) return "Klant";
  if (/- PROJECTS\//.test(pad)) return "Eigen";
  return null;
}

function vandaag() { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
function leesDatum(v) {
  if (!v) return null;
  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}
const MAAND = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
function kortDatum(d) {
  const nu = vandaag();
  return d.getDate() + " " + MAAND[d.getMonth()] + (d.getFullYear() !== nu.getFullYear() ? " " + d.getFullYear() : "");
}
function dagenTot(d) { return Math.round((d - vandaag()) / 864e5); }
/* "[[Verbouwstromen]]" of "[[_Sales - MOCS|Sales]]" wordt leesbare tekst */
function linkTekst(v) {
  if (v == null || v === "") return "";
  if (Array.isArray(v)) return v.map(linkTekst).filter(Boolean).join(", ");
  return String(v).replace(/\[\[([^\]|]+)\|?([^\]]*)\]\]/g, (_, a, b) => b || a);
}
/* Taaktekst zonder Tasks-metadata, zoals de kopregel in het projectsjabloon */
function taakTekst(regel) {
  return linkTekst(regel.replace(/^\s*[-*]\s*\[.\]\s*/, "").replace(/\s[➕📅⏫🔺🛫✅🔽⏳❌].*$/u, "")).trim();
}

function el(tag, cls, tekst, ouder) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (tekst != null) e.textContent = tekst;
  if (ouder) ouder.appendChild(e);
  return e;
}

class BordView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.weergave = "bord";
    this.gekozen = null;
    this.projecten = [];
    this.bezig = null;
  }
  getViewType() { return VIEW; }
  getDisplayText() { return "Projectbord"; }
  getIcon() { return "kanban-square"; }

  async onOpen() {
    this.contentEl.addClass("kpb");
    await this.ververs();
    const later = () => { clearTimeout(this.bezig); this.bezig = setTimeout(() => this.ververs(), 300); };
    this.registerEvent(this.app.metadataCache.on("changed", later));
    this.registerEvent(this.app.vault.on("rename", later));
    this.registerEvent(this.app.vault.on("delete", later));
  }
  async onClose() { clearTimeout(this.bezig); }

  async verzamel() {
    const app = this.app, uit = [];
    for (const f of app.vault.getMarkdownFiles()) {
      const soort = soortVan(f.path);
      if (!soort) continue;
      const cache = app.metadataCache.getFileCache(f);
      const fm = cache && cache.frontmatter;
      if (!fm || fm.type !== "project") continue;
      const taken = (cache.listItems || []).filter(li => li.task !== undefined);
      let regels = null;
      if (taken.length) regels = (await app.vault.cachedRead(f)).split("\n");
      const lijst = taken.map(li => ({
        status: li.task,
        tekst: regels ? taakTekst(regels[li.position.start.line] || "") : "",
        regel: li.position.start.line + 1,
      }));
      const open = lijst.filter(t => t.status === " " || t.status === "/");
      uit.push({
        file: f, naam: f.basename, soort, fm,
        status: KOLOMMEN.includes(fm.status) ? fm.status : (fm.status || "Zonder status"),
        deadline: leesDatum(fm.deadline),
        organisatie: linkTekst(fm.organisatie),
        taken: lijst, open: open.length, volgende: open.length ? open[0].tekst : "",
        bijgewerkt: leesDatum(fm.updated),
      });
    }
    return uit;
  }

  async ververs() {
    this.projecten = await this.verzamel();
    if (this.gekozen && !this.projecten.some(p => p.file.path === this.gekozen)) this.gekozen = null;
    this.teken();
  }

  teken() {
    const root = this.contentEl;
    root.empty ? root.empty() : (root.innerHTML = "");
    const kop = el("div", "kpb-kop", null, root);
    el("h2", "kpb-titel", "Projectbord", kop);
    const tabs = el("div", "kpb-tabs", null, kop);
    tabs.setAttribute("role", "tablist");
    for (const [k, l] of [["bord", "Bord"], ["lijst", "Lijst"]]) {
      const b = el("button", "kpb-tab", l, tabs);
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(this.weergave === k));
      b.onclick = () => { this.weergave = k; this.teken(); };
    }
    el("span", "kpb-noot", "Versie 0.1 leest alleen", kop);

    const romp = el("div", "kpb-romp", null, root);
    const links = el("div", "kpb-links", null, romp);
    if (this.weergave === "bord") this.tekenBord(links); else this.tekenLijst(links);
    this.tekenPaneel(el("div", "kpb-paneel", null, romp));
  }

  deadlineLabel(p) {
    if (!p.deadline) return ["", "geen deadline"];
    const k = dagenTot(p.deadline), t = kortDatum(p.deadline);
    if (p.status === "Afgerond") return ["", t];
    if (k < 0) return ["kpb-laat", t + ", " + -k + " d te laat"];
    if (k <= 7) return ["kpb-bijna", t + ", nog " + k + " d"];
    return ["", t + ", nog " + k + " d"];
  }

  zichtbaar(p) {
    if (p.status !== "Afgerond") return true;
    if (!p.bijgewerkt) return true;
    return dagenTot(p.bijgewerkt) >= -AFGEROND_DAGEN;
  }

  tekenBord(ouder) {
    const bord = el("div", "kpb-bord", null, ouder);
    const extra = [...new Set(this.projecten.map(p => p.status).filter(s => !KOLOMMEN.includes(s)))];
    for (const kol of [...KOLOMMEN, ...extra]) {
      const items = this.projecten.filter(p => p.status === kol && this.zichtbaar(p))
        .sort((a, b) => (a.deadline || 8.64e15) - (b.deadline || 8.64e15));
      const k = el("div", "kpb-kolom", null, bord);
      const h = el("div", "kpb-kolomkop", null, k);
      el("span", null, kol === "Afgerond" ? "Afgerond, laatste " + AFGEROND_DAGEN + " dagen" : kol, h);
      el("span", "kpb-aantal", String(items.length), h);
      for (const p of items) this.tekenKaart(k, p);
    }
  }

  tekenKaart(ouder, p) {
    const c = el("div", "kpb-kaart" + (p.file.path === this.gekozen ? " is-gekozen" : ""), null, ouder);
    c.tabIndex = 0;
    el("div", "kpb-kaartnaam", p.naam, c);
    const r = el("div", "kpb-meta", null, c);
    el("span", "kpb-pil", p.soort, r);
    const [cls, t] = this.deadlineLabel(p);
    el("span", cls, t, r);
    if (p.organisatie) el("div", "kpb-org", p.organisatie, c);
    const o = el("div", "kpb-meta", null, c);
    el("span", null, p.open + (p.open === 1 ? " open taak" : " open taken"), o);
    if (p.volgende) el("div", "kpb-volgende", "Volgende: " + p.volgende, c);
    c.onclick = () => this.kies(p);
    c.ondblclick = () => this.open(p);
    c.onkeydown = e => { if (e.key === "Enter") this.kies(p); };
  }

  tekenLijst(ouder) {
    const wrap = el("div", "kpb-tabelwrap", null, ouder);
    const t = el("table", "kpb-tabel", null, wrap);
    const kop = el("tr", null, null, el("thead", null, null, t));
    for (const h of ["Project", "Soort", "Status", "Deadline", "Organisatie", "Open"]) el("th", null, h, kop);
    const tb = el("tbody", null, null, t);
    const rijen = [...this.projecten].sort((a, b) => (a.deadline || 8.64e15) - (b.deadline || 8.64e15));
    for (const p of rijen) {
      const tr = el("tr", p.file.path === this.gekozen ? "is-gekozen" : null, null, tb);
      const a = el("a", "kpb-link", p.naam, el("td", null, null, tr));
      a.href = "#";
      a.onclick = e => { e.preventDefault(); this.kies(p); };
      el("td", null, p.soort, tr);
      el("td", null, p.status, tr);
      const [cls, txt] = this.deadlineLabel(p);
      el("td", cls, txt, tr);
      el("td", null, p.organisatie, tr);
      el("td", null, String(p.open), tr);
    }
  }

  tekenPaneel(ouder) {
    const p = this.projecten.find(x => x.file.path === this.gekozen);
    if (!p) { el("p", "kpb-leeg", "Kies een kaart om de eigenschappen en taken van de note te zien.", ouder); return; }
    el("div", "kpb-paneelnaam", p.naam, ouder);
    el("div", "kpb-pad", p.file.path, ouder);
    const knop = el("button", "kpb-knop", "Open note", ouder);
    knop.onclick = () => this.open(p);
    el("h4", null, "Eigenschappen", ouder);
    const dl = el("dl", "kpb-props", null, ouder);
    for (const [k, v] of Object.entries(p.fm)) {
      if (k === "position") continue;
      el("dt", null, k, dl);
      el("dd", null, Array.isArray(v) ? v.map(linkTekst).join(", ") : linkTekst(v), dl);
    }
    el("h4", null, "Taken", ouder);
    if (!p.taken.length) el("p", "kpb-leeg", "Geen taken in deze note.", ouder);
    const ul = el("ul", "kpb-taken", null, ouder);
    for (const t of p.taken) {
      const li = el("li", t.status === "x" || t.status === "-" ? "is-klaar" : null, null, ul);
      el("span", "kpb-vink", t.status === "x" ? "✓" : t.status === "-" ? "–" : "", li);
      el("span", null, t.tekst, li);
    }
  }

  kies(p) {
    this.gekozen = p.file.path;
    this.teken();
    /* Op een smal scherm staat het paneel onder het bord: scroll ernaartoe */
    const paneel = this.contentEl.querySelector(".kpb-paneel");
    if (paneel && this.contentEl.clientWidth < 760) paneel.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  open(p) { this.app.workspace.getLeaf("tab").openFile(p.file); }
}

module.exports = class KoosProjectbord extends Plugin {
  async onload() {
    this.registerView(VIEW, leaf => new BordView(leaf, this));
    this.addRibbonIcon("kanban-square", "Projectbord openen", () => this.activeer());
    this.addCommand({ id: "open-projectbord", name: "Projectbord openen", callback: () => this.activeer() });
  }
  async activeer() {
    const ws = this.app.workspace;
    let leaf = ws.getLeavesOfType(VIEW)[0];
    if (!leaf) { leaf = ws.getLeaf("tab"); await leaf.setViewState({ type: VIEW, active: true }); }
    ws.revealLeaf(leaf);
  }
};
module.exports.__test = { soortVan, taakTekst, linkTekst, BordView };
