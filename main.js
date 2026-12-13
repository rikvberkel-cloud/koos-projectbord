/* Koos projectbord, versie 0.7.
   Leest projecten uit de metadata-cache en toont ze als bord, lijst en paneel.
   Wijzigt status en deadline, en vinkt taken af, pas na een klik op Wegschrijven, met de diff vooraf.
   Status: eigenschap via processFrontMatter en de note of projectmap naar de statusmap. */
"use strict";
const { Plugin, ItemView, TFile, TFolder, Notice, Platform } = require("obsidian");

const VIEW = "koos-projectbord";
const KOLOMMEN = ["Backlog", "Actief", "Afgerond"];
const AFGEROND_DAGEN = 30;
const SOORTEN = [["Alle", "Alle"], ["Eigen", "Eigen"], ["Klant", "Klant"], ["Business development", "Business dev."]];
const isOpen = t => t.status === " " || t.status === "/";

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

function isoDatum(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
/* Afvinken in het formaat van de Tasks-plugin: [x] en ✅ met de datum, vóór een blokverwijzing ^id.
   Een herhalende taak (🔁) weigert hij: de volgende keer maakt alleen Tasks zelf aan. */
function afvinkRegel(ruw, datum) {
  if (!/^\s*[-*]\s*\[[ /]\]/.test(ruw)) return { fout: "Deze taak is niet open." };
  if (ruw.includes("🔁")) return { fout: "Een herhalende taak vink je af in de note zelf, zodat Tasks de volgende aanmaakt." };
  let regel = ruw.replace(/^(\s*[-*]\s*)\[[ /]\]/, "$1[x]").replace(/\s+$/, "");
  const blok = regel.match(/\s\^[\w-]+$/);
  const kern = blok ? regel.slice(0, blok.index) : regel;
  return { nieuw: kern + " ✅ " + datum + (blok ? blok[0] : "") };
}

/* Statusmap op naam: "01. Actief" of "Actief" */
const STATUSMAP = /^(?:\d+\.\s*)?(Backlog|Actief|Afgerond)$/;
/* Plan voor verhuizen bij een nieuwe status. pad: pad van de note.
   buren: namen van de mappen naast de statusmap. Geeft {van, naar, nieuwPad}, {zelfde} of {fout}. */
function verhuisPlan(pad, nieuw, buren) {
  const d = pad.split("/");
  let i = -1;
  for (let k = d.length - 2; k >= 0; k--) if (STATUSMAP.test(d[k])) { i = k; break; }
  if (i < 0) return { fout: "Deze note staat niet in een statusmap. Alleen de eigenschap verandert." , alleenEigenschap: true };
  const huidig = STATUSMAP.exec(d[i])[1];
  if (huidig === nieuw) return { zelfde: true };
  const doel = buren.find(n => { const m = STATUSMAP.exec(n); return m && m[1] === nieuw; });
  const ouder = d.slice(0, i).join("/");
  if (!doel) return { fout: "Er is geen map voor " + nieuw + " naast " + d[i] + " in " + ouder + ". Er verandert niets." };
  const van = d.slice(0, i + 2).join("/");
  const naar = (ouder ? ouder + "/" : "") + doel + "/" + d[i + 1];
  return { van, naar, nieuwPad: naar + (d.length > i + 2 ? "/" + d.slice(i + 2).join("/") : ""), vanMap: d[i], naarMap: doel };
}
/* Diff van frontmatter-regels: zet = {sleutel: nieuwe waarde of ""} */
function frontmatterDiff(tekst, zet) {
  const regels = tekst.split("\n");
  const eind = regels[0] === "---" ? regels.indexOf("---", 1) : -1;
  const rijen = [];
  for (const [k, v] of Object.entries(zet)) {
    const nieuw = k + ":" + (v ? " " + v : "");
    let gevonden = false;
    for (let i = 1; i < eind; i++) {
      if (new RegExp("^" + k + ":").test(regels[i])) {
        gevonden = true;
        if (regels[i].trim() !== nieuw) rijen.push({ regel: i + 1, oud: regels[i], nieuw });
      }
    }
    if (!gevonden) rijen.push({ regel: eind > 0 ? eind + 1 : 1, oud: null, nieuw });
  }
  return rijen;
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
    this.wacht = null;
    this.laatste = null;
    this.melding = null;
  }
  getViewType() { return VIEW; }
  getDisplayText() { return "Projectbord"; }
  getIcon() { return "kanban-square"; }

  async onOpen() {
    this.contentEl.addClass("kpb");
    try { await this.ververs(); } catch (e) { this.toonFout(e); }
    const later = () => { clearTimeout(this.bezig); this.bezig = setTimeout(() => this.ververs().catch(e => this.toonFout(e)), 300); };
    this.registerEvent(this.app.metadataCache.on("changed", later));
    this.registerEvent(this.app.vault.on("rename", later));
    this.registerEvent(this.app.vault.on("delete", later));
  }
  async onClose() { clearTimeout(this.bezig); }

  /* Een fout blijft zichtbaar in het tabblad en komt in data.json van de plugin, zodat hij na te lezen is */
  toonFout(e) {
    const tekst = String((e && e.stack) || e);
    console.error("Koos projectbord", e);
    const root = this.contentEl;
    root.empty ? root.empty() : (root.innerHTML = "");
    el("h3", null, "Het projectbord kon niet laden", root);
    el("pre", "kpb-fout", tekst, root);
    if (this.plugin && this.plugin.saveData) this.plugin.saveData({ fout: tekst, tijd: new Date().toString() }).catch(() => {});
  }

  /* Taken van één note, met de tekst van de regel. Gecachet op mtime, zodat verversen snel blijft. */
  async takenVan(f) {
    this.cache = this.cache || new Map();
    const c = this.cache.get(f.path), mtime = f.stat ? f.stat.mtime : 0;
    if (c && c.mtime === mtime && mtime) return c.taken;
    const meta = this.app.metadataCache.getFileCache(f);
    const items = ((meta && meta.listItems) || []).filter(li => li.task !== undefined);
    let regels = [];
    if (items.length) regels = (await this.app.vault.cachedRead(f)).split("\n");
    const taken = items.map(li => {
      const ruw = regels[li.position.start.line] || "";
      return { status: li.task, ruw, tekst: taakTekst(ruw), regel: li.position.start.line + 1, file: f };
    });
    this.cache.set(f.path, { mtime, taken });
    return taken;
  }

  /* Een link uit een eigenschap, zoals "[[Lead - MOOI]]", wordt een bestand. Een mapnote geeft alle notes in zijn map. */
  bronnenVan(waarde, vanPad) {
    const uit = [];
    for (const v of [].concat(waarde || [])) {
      const m = String(v).match(/\[\[([^\]|#]+)/);
      if (!m) continue;
      const f = this.app.metadataCache.getFirstLinkpathDest(m[1].trim(), vanPad);
      if (f) uit.push(...this.mapOfNote(f));
    }
    return uit;
  }
  mapOfNote(f) {
    const map = f.path.split("/").slice(0, -1);
    if (map.length && map[map.length - 1] === f.basename) {
      const pre = map.join("/") + "/";
      const rest = this.app.vault.getMarkdownFiles().filter(x => x.path.startsWith(pre) && x !== f);
      return [f, ...rest];
    }
    return [f];
  }

  async verzamel() {
    const app = this.app, uit = [], alle = app.vault.getMarkdownFiles();
    const projecten = [];
    for (const f of alle) {
      const soort = soortVan(f.path);
      if (!soort) continue;
      const cache = app.metadataCache.getFileCache(f);
      const fm = cache && cache.frontmatter;
      if (fm && fm.type === "project") projecten.push({ f, soort, fm });
    }
    /* Taken met een teken, zoals 🧳, uit de hele kluis behalve Archive. Alleen als een project een teken heeft. */
    const tekens = [...new Set(projecten.map(p => p.fm.teken).filter(Boolean).map(String))];
    const metTeken = {};
    if (tekens.length) {
      for (const f of alle) {
        if (/ARCHIVE\//i.test(f.path)) continue;
        for (const t of await this.takenVan(f)) for (const k of tekens) if (t.ruw.includes(k)) (metTeken[k] = metTeken[k] || []).push(t);
      }
    }
    for (const { f, soort, fm } of projecten) {
      /* Eerst de note zelf, dan de rest van een projectmap, dan lead en bron, dan de taken met het teken. Lead telt niet bij Afgerond. */
      const bestanden = [f, ...this.mapOfNote(f)];
      if (fm.status !== "Afgerond") bestanden.push(...this.bronnenVan(fm.lead, f.path));
      bestanden.push(...this.bronnenVan(fm.bron, f.path));
      const gezien = new Set(), lijst = [];
      const voeg = t => { const k = t.file.path + ":" + t.regel; if (!gezien.has(k)) { gezien.add(k); lijst.push(t); } };
      for (const b of bestanden) for (const t of await this.takenVan(b)) voeg(t);
      if (fm.teken) for (const t of metTeken[String(fm.teken)] || []) voeg(t);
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
    /* Bewaar de scrollstand, zodat het bord niet naar boven springt bij een klik in het paneel */
    const y = root.scrollTop || 0;
    this.tekenInhoud(root);
    root.scrollTop = y;
    const wacht = root.querySelector(".kpb-wacht");
    if (wacht && wacht.scrollIntoView) wacht.scrollIntoView({ block: "nearest" });
  }

  tekenInhoud(root) {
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
    /* Wisselen per soort. De keuze blijft bewaard op dit apparaat zolang Obsidian open is. */
    const soortKeus = this.plugin && this.plugin.soort || "Alle";
    const st = el("div", "kpb-tabs kpb-soorten", null, kop);
    st.setAttribute("role", "tablist");
    st.setAttribute("aria-label", "Soort project");
    for (const [k, l] of SOORTEN) {
      const n = k === "Alle" ? this.projecten.length : this.projecten.filter(p => p.soort === k).length;
      const b = el("button", "kpb-tab", l + " " + n, st);
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(soortKeus === k));
      b.onclick = () => { if (this.plugin) this.plugin.soort = k; this.teken(); };
    }
    el("span", "kpb-noot", "Wijzigingen pas na Wegschrijven", kop);
    /* Paneel in- en uitklappen. Een wijziging die wacht op Wegschrijven houdt het paneel open. */
    const dicht = this.paneelDicht && !this.wacht;
    const pk = el("button", "kpb-paneelknop", dicht ? "Paneel tonen" : "Paneel verbergen", kop);
    pk.setAttribute("aria-expanded", String(!dicht));
    pk.onclick = () => { this.paneelDicht = !dicht; this.teken(); };

    const romp = el("div", "kpb-romp", null, root);
    const links = el("div", "kpb-links", null, romp);
    if (this.weergave === "bord") this.tekenBord(links); else this.tekenLijst(links);
    if (dicht) romp.classList.add("is-zonder-paneel");
    else this.tekenPaneel(el("div", "kpb-paneel", null, romp));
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
    const soort = this.plugin && this.plugin.soort || "Alle";
    if (soort !== "Alle" && p.soort !== soort) return false;
    if (p.status !== "Afgerond") return true;
    /* De datum van afronden telt. Zonder afgerond, bij oudere projecten, telt updated. */
    const d = leesDatum(p.fm.afgerond) || p.bijgewerkt;
    if (!d) return true;
    return dagenTot(d) >= -AFGEROND_DAGEN;
  }

  tekenBord(ouder) {
    const bord = el("div", "kpb-bord", null, ouder);
    const extra = [...new Set(this.projecten.map(p => p.status).filter(s => !KOLOMMEN.includes(s)))];
    for (const kol of [...KOLOMMEN, ...extra]) {
      const items = this.projecten.filter(p => p.status === kol && this.zichtbaar(p))
        .sort((a, b) => (a.deadline || 8.64e15) - (b.deadline || 8.64e15));
      const k = el("div", "kpb-kolom", null, bord);
      k.dataset.status = kol;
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
    c.ondblclick = () => this.openNote(p);
    c.onkeydown = e => { if (e.key === "Enter") this.kies(p); };
    if (Platform && Platform.isMobile) { c.onclick = () => this.kies(p); return; }
    /* Slepen met de muis: loslaten op een andere kolom stelt een nieuwe status voor */
    c.onpointerdown = e => {
      if (e.button !== 0) return;
      const start = { x: e.clientX, y: e.clientY };
      let spook = null, doel = null;
      const beweeg = ev => {
        if (!spook) {
          if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 6) return;
          const r = c.getBoundingClientRect();
          spook = c.cloneNode(true); spook.classList.add("kpb-spook");
          spook.style.width = r.width + "px"; document.body.appendChild(spook);
          spook.dx = start.x - r.left; spook.dy = start.y - r.top; c.classList.add("is-opgetild");
        }
        spook.style.left = ev.clientX - spook.dx + "px"; spook.style.top = ev.clientY - spook.dy + "px";
        this.contentEl.querySelectorAll(".kpb-kolom").forEach(k => k.classList.remove("is-doel"));
        const onder = document.elementFromPoint(ev.clientX, ev.clientY);
        doel = onder && onder.closest(".kpb-kolom");
        if (doel && KOLOMMEN.includes(doel.dataset.status)) doel.classList.add("is-doel"); else doel = null;
      };
      const los = () => {
        document.removeEventListener("pointermove", beweeg);
        document.removeEventListener("pointerup", los);
        if (!spook) { this.kies(p); return; }
        spook.remove(); c.classList.remove("is-opgetild");
        if (doel && doel.dataset.status !== p.status) this.stel(p, { status: doel.dataset.status });
        else this.teken();
      };
      document.addEventListener("pointermove", beweeg);
      document.addEventListener("pointerup", los);
    };
  }

  tekenLijst(ouder) {
    const wrap = el("div", "kpb-tabelwrap", null, ouder);
    const t = el("table", "kpb-tabel", null, wrap);
    const kop = el("tr", null, null, el("thead", null, null, t));
    for (const h of ["Project", "Soort", "Status", "Deadline", "Organisatie", "Open"]) el("th", null, h, kop);
    const tb = el("tbody", null, null, t);
    const soort = this.plugin && this.plugin.soort || "Alle";
    const rijen = this.projecten.filter(p => soort === "Alle" || p.soort === soort).sort((a, b) => (a.deadline || 8.64e15) - (b.deadline || 8.64e15));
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

  /* Wijziging klaarzetten: nog niets geschreven */
  async stel(p, zet) {
    /* Naar Afgerond: de datum van vandaag in afgerond. Terug uit Afgerond: afgerond leeg. */
    if (zet.status && !("afgerond" in zet)) {
      if (zet.status === "Afgerond" && p.status !== "Afgerond") { const d = vandaag(); zet = Object.assign({}, zet, { afgerond: isoDatum(d) }); }
      else if (zet.status !== "Afgerond" && p.fm.afgerond) zet = Object.assign({}, zet, { afgerond: "" });
    }
    const tekst = await this.app.vault.read(p.file);
    const rijen = frontmatterDiff(tekst, zet);
    let plan = null;
    if (zet.status) {
      const pad = p.file.path.split("/");
      let i = -1;
      for (let k = pad.length - 2; k >= 0; k--) if (STATUSMAP.test(pad[k])) { i = k; break; }
      const ouder = i >= 0 ? this.app.vault.getAbstractFileByPath(pad.slice(0, i).join("/") || "/") : null;
      const buren = ouder && ouder.children ? ouder.children.filter(c => c instanceof TFolder || c.children).map(c => c.name) : [];
      plan = verhuisPlan(p.file.path, zet.status, buren);
      if (plan.fout && !plan.alleenEigenschap) { this.wacht = null; this.melding = plan.fout; this.gekozen = p.file.path; this.teken(); return; }
    }
    if (!rijen.length && !(plan && plan.van)) { this.wacht = null; this.melding = "Er verandert niets."; this.teken(); return; }
    this.gekozen = p.file.path;
    this.melding = plan && plan.alleenEigenschap ? plan.fout : null;
    this.wacht = { pad: p.file.path, zet, rijen, plan: plan && plan.van ? plan : null,
      terug: Object.fromEntries(Object.keys(zet).map(k => [k, p.fm[k] == null ? "" : String(p.fm[k])])) };
    this.laatste = null;
    this.teken();
  }

  /* Taak afvinken of terugzetten klaarzetten: één regel, nog niets geschreven */
  stelTaak(p, t, oud, nieuw) {
    this.gekozen = p.file.path;
    this.melding = null;
    this.laatste = null;
    this.wacht = { pad: t.file.path, taak: { regel: t.regel, oud, nieuw }, rijen: [{ regel: t.regel, oud, nieuw }], plan: null };
    this.teken();
  }
  vink(p, t) {
    const r = afvinkRegel(t.ruw, isoDatum(vandaag()));
    if (r.fout) { this.wacht = null; this.melding = r.fout; this.gekozen = p.file.path; return this.teken(); }
    this.stelTaak(p, t, t.ruw, r.nieuw);
  }

  /* Na de klik op Wegschrijven bij een taak: alleen als de regel nog precies zo staat */
  async schrijfTaak(w) {
    const app = this.app, f = app.vault.getAbstractFileByPath(w.pad);
    if (!(f instanceof TFile)) { this.melding = "De note is verplaatst of weg. Er is niets geschreven."; this.wacht = null; return this.ververs(); }
    let gelukt = false;
    try {
      await app.vault.process(f, tekst => {
        const regels = tekst.split("\n");
        const i = w.taak.regel - 1;
        if (regels[i] !== w.taak.oud) return tekst;
        regels[i] = w.taak.nieuw; gelukt = true;
        return regels.join("\n");
      });
      if (gelukt) {
        this.laatste = { pad: this.gekozen, wat: "taak in " + f.basename, taak: { pad: w.pad, regel: w.taak.regel, oud: w.taak.nieuw, nieuw: w.taak.oud } };
        this.melding = null;
        new Notice("Weggeschreven: " + f.basename);
      } else this.melding = "De regel in " + f.basename + " is intussen veranderd. Er is niets geschreven.";
    } catch (e) {
      this.melding = "Wegschrijven mislukte: " + (e && e.message ? e.message : e) + ". Kijk de note na.";
    }
    this.wacht = null;
    this.cache && this.cache.delete(w.pad);
    await this.ververs();
  }

  /* Na de klik op Wegschrijven */
  async schrijf() {
    const w = this.wacht; if (!w) return;
    if (w.taak) return this.schrijfTaak(w);
    const app = this.app, f = app.vault.getAbstractFileByPath(w.pad);
    if (!(f instanceof TFile)) { this.melding = "De note is verplaatst of weg. Er is niets geschreven."; this.wacht = null; return this.ververs(); }
    if (w.plan && app.vault.getAbstractFileByPath(w.plan.naar)) {
      this.melding = "Op " + w.plan.naar + " staat al iets. Er is niets geschreven."; this.wacht = null; return this.teken();
    }
    try {
      await app.fileManager.processFrontMatter(f, fm => {
        for (const [k, v] of Object.entries(w.zet)) { if (v === "" && k === "afgerond") delete fm[k]; else fm[k] = v === "" ? null : v; }
      });
      /* Een datum blijft een datum: geen aanhalingstekens om YYYY-MM-DD */
      if (w.zet.deadline || w.zet.afgerond) await app.vault.process(f, t => t.replace(/^(deadline|afgerond): ['"](\d{4}-\d{2}-\d{2})['"]\s*$/gm, "$1: $2"));
      let nieuwPad = w.pad;
      if (w.plan) {
        await app.fileManager.renameFile(app.vault.getAbstractFileByPath(w.plan.van), w.plan.naar);
        nieuwPad = w.plan.nieuwPad;
      }
      this.laatste = { pad: nieuwPad, terug: w.terug, wat: w.rijen.map(r => r.nieuw).join(", ") + (w.plan ? ", naar " + w.plan.naarMap : "") };
      this.gekozen = nieuwPad;
      this.melding = null;
      new Notice("Weggeschreven: " + f.basename);
    } catch (e) {
      this.melding = "Wegschrijven mislukte: " + (e && e.message ? e.message : e) + ". Kijk de note na.";
    }
    this.wacht = null;
    await this.ververs();
  }

  tekenWijziging(ouder) {
    if (this.melding) el("div", "kpb-melding", this.melding, ouder);
    const w = this.wacht;
    if (w) {
      const blok = el("div", "kpb-wacht", null, ouder);
      el("div", "kpb-wachtkop", "Nog niet weggeschreven", blok);
      el("div", "kpb-pad", w.pad, blok);
      const pre = el("div", "kpb-diff", null, blok);
      for (const r of w.rijen) {
        if (r.oud != null) el("div", "kpb-min", "- " + r.oud, pre);
        el("div", "kpb-plus", "+ " + r.nieuw, pre);
      }
      if (w.taak) el("div", "kpb-map", "Regel " + w.taak.regel + ": " + (w.taak.nieuw.includes("[x]") ? "afvinken" : "terug naar open"), blok);
      if (w.plan) {
        el("div", "kpb-map", "Verplaatst " + (w.plan.van === w.pad ? "de note" : "de projectmap") + " van " + w.plan.vanMap + " naar " + w.plan.naarMap, blok);
        el("div", "kpb-pad", w.plan.naar, blok);
      }
      const k = el("div", "kpb-knoppen", null, blok);
      const ja = el("button", "mod-cta", "Wegschrijven", k);
      ja.onclick = () => this.schrijf();
      el("button", null, "Annuleren", k).onclick = () => { this.wacht = null; this.melding = null; this.teken(); };
      return;
    }
    const l = this.laatste;
    if (l && l.pad === this.gekozen) {
      const blok = el("div", "kpb-klaar", null, ouder);
      el("div", null, "Weggeschreven: " + l.wat, blok);
      const p = this.projecten.find(x => x.file.path === l.pad);
      if (p && l.taak) el("button", null, "Terugzetten", blok).onclick = () => {
        const t = { file: this.app.vault.getAbstractFileByPath(l.taak.pad), regel: l.taak.regel };
        if (!t.file) { this.melding = "De note is verplaatst of weg."; this.laatste = null; return this.teken(); }
        this.stelTaak(p, t, l.taak.oud, l.taak.nieuw);
      };
      else if (p) el("button", null, "Terugzetten", blok).onclick = () => { this.laatste = null; this.stel(p, l.terug); };
    }
  }

  tekenPaneel(ouder) {
    const p = this.projecten.find(x => x.file.path === this.gekozen);
    if (!p) { if (this.melding) el("div", "kpb-melding", this.melding, ouder); el("p", "kpb-leeg", "Kies een kaart om de eigenschappen en taken van de note te zien.", ouder); return; }
    el("div", "kpb-paneelnaam", p.naam, ouder);
    el("div", "kpb-pad", p.file.path, ouder);
    el("button", "kpb-knop", "Open note", ouder).onclick = () => this.openNote(p);
    this.tekenWijziging(ouder);
    /* Open taken eerst, boven de eigenschappen */
    const takenBlok = el("div", "kpb-takenblok", null, ouder);
    el("h4", null, "Eigenschappen", ouder);
    const dl = el("dl", "kpb-props", null, ouder);
    const bezet = !!this.wacht;
    for (const [k, v] of Object.entries(p.fm)) {
      el("dt", null, k, dl);
      const dd = el("dd", null, null, dl);
      if (k === "status" && KOLOMMEN.includes(p.status)) {
        const sel = el("select", "dropdown", null, dd);
        sel.setAttribute("aria-label", "status");
        for (const s of KOLOMMEN) { const o = el("option", null, s, sel); o.value = s; o.selected = s === p.status; }
        sel.disabled = bezet;
        sel.onchange = () => this.stel(p, { status: sel.value });
      } else if (k === "deadline") {
        const inp = el("input", null, null, dd);
        inp.type = "date"; inp.setAttribute("aria-label", "deadline");
        inp.value = p.deadline ? String(p.fm.deadline).slice(0, 10) : "";
        inp.disabled = bezet;
        inp.onchange = () => this.stel(p, { deadline: inp.value });
      } else dd.textContent = Array.isArray(v) ? v.map(linkTekst).join(", ") : linkTekst(v);
    }
    if (!("deadline" in p.fm)) {
      el("dt", null, "deadline", dl);
      const inp = el("input", null, null, el("dd", null, null, dl));
      inp.type = "date"; inp.setAttribute("aria-label", "deadline"); inp.disabled = bezet;
      inp.onchange = () => this.stel(p, { deadline: inp.value });
    }
    ouder = takenBlok;
    el("h4", null, "Taken, " + p.open + " open", ouder);
    if (!p.taken.length) el("p", "kpb-leeg", "Geen taken bij dit project.", ouder);
    const ul = el("ul", "kpb-taken", null, ouder);
    /* Open taken eerst, in hun eigen volgorde. Daarna afgevinkt en vervallen. */
    const gesorteerd = [...p.taken.filter(isOpen), ...p.taken.filter(t => !isOpen(t))];
    for (const t of gesorteerd) {
      const li = el("li", t.status === "x" || t.status === "-" ? "is-klaar" : null, null, ul);
      if (t.status === " " || t.status === "/") {
        const b = el("button", "kpb-vink kpb-vinkknop", "", li);
        b.setAttribute("aria-label", "Afvinken: " + t.tekst);
        b.title = "Afvinken";
        b.disabled = bezet;
        b.onclick = () => this.vink(p, t);
      } else el("span", "kpb-vink", t.status === "x" ? "✓" : t.status === "-" ? "–" : "", li);
      const tk = el("span", null, t.tekst, li);
      if (t.file && t.file !== p.file) el("span", "kpb-bron", t.file.basename, tk);
    }
  }

  kies(p) {
    if (this.gekozen !== p.file.path) { this.wacht = null; this.melding = null; }
    this.gekozen = p.file.path;
    this.paneelDicht = false;
    this.teken();
    /* Op een smal scherm staat het paneel onder het bord: scroll ernaartoe */
    const paneel = this.contentEl.querySelector(".kpb-paneel");
    if (paneel && this.contentEl.clientWidth < 1100) paneel.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  /* Niet "open" noemen: dat is de levenscyclus van View in Obsidian en dan draait onOpen nooit */
  openNote(p) { this.app.workspace.getLeaf("tab").openFile(p.file); }
}

module.exports = class KoosProjectbord extends Plugin {
  async onload() {
    this.registerView(VIEW, leaf => new BordView(leaf, this));
    this.addRibbonIcon("kanban-square", "Projectbord openen", () => this.activeer());
    this.addCommand({ id: "open-projectbord", name: "Projectbord openen", callback: () => this.activeer() });
    /* Link in een note: [Projectbord](obsidian://koos-projectbord) */
    this.registerObsidianProtocolHandler("koos-projectbord", () => this.activeer());
    /* Knop in een note: een codeblok met de taal projectbord */
    this.registerMarkdownCodeBlockProcessor("projectbord", (bron, el) => {
      const knop = el.createEl("button", { text: "Open het projectbord", cls: "mod-cta" });
      knop.onclick = () => this.activeer();
    });
  }
  async activeer() {
    try {
      const ws = this.app.workspace;
      let leaf = ws.getLeavesOfType(VIEW)[0];
      if (!leaf) { leaf = ws.getLeaf("tab"); await leaf.setViewState({ type: VIEW, active: true }); }
      await ws.revealLeaf(leaf);
    } catch (e) {
      console.error("Koos projectbord", e);
      new Notice("Projectbord openen mislukte: " + (e && e.message ? e.message : e));
      await this.saveData({ fout: String((e && e.stack) || e), tijd: new Date().toString() }).catch(() => {});
    }
  }
};
module.exports.__test = { soortVan, taakTekst, linkTekst, verhuisPlan, frontmatterDiff, afvinkRegel, BordView };
