/* Koos projectbord, versie 1.0.
   Leest projecten uit de metadata-cache en toont ze als bord, lijst en paneel.
   Wijzigt status en deadline, en vinkt taken af of bewerkt ze, pas na een klik op Wegschrijven, met de wijziging vooraf.
   Taken: de status komt uit de regel zelf, niet uit de metadata-cache, die na het wegschrijven kan achterlopen.
   Meerdere taakwijzigingen staan samen klaar en gaan in één keer weg.
   Status: eigenschap via processFrontMatter en de note of projectmap naar de statusmap. */
"use strict";
const { Plugin, ItemView, TFile, TFolder, Notice, Platform } = require("obsidian");

const VIEW = "koos-projectbord";
const KOLOMMEN = ["Backlog", "Actief", "Afgerond"];
/* Fasen van een lead, in de volgorde van de funnel. Geen vervolg staat in de submap Afgerond van Salesfunnel. */
const FASES = ["Leadlist", "Leadlist prio", "Benaderd", "In gesprek", "Voorstel en onderhandeling", "Offerte gestuurd", "Gewonnen", "Geen vervolg"];
const GEEN_VERVOLG = "Geen vervolg";
const isLeadPad = pad => /Sales\/Salesfunnel\//.test(pad) && !/ARCHIVE\//i.test(pad);
/* Voorstellen in deze mappen zijn voorbeelden of regels, geen echte vragen */
const GEEN_VOORSTEL = /ARCHIVE\/|10\.4 - Agents\/(Instructies|Hulpnotes)\/|10\.1 - System rules\//i;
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
/* De iconen van de Tasks-plugin. Alles vanaf het eerste icoon is metadata. */
const META = /\s[➕📅⏫🔺🔼🔽⏬🛫⏳✅❌🔁🆔⛔🏁]/u;
const PRIO_RE = /\s*[🔺⏫🔼🔽⏬]️?/gu;
const PRIOS = [["", "Geen prio"], ["🔺", "🔺 Hoogste"], ["⏫", "⏫ Hoog"], ["🔼", "🔼 Middel"], ["🔽", "🔽 Laag"], ["⏬", "⏬ Laagste"]];
const TAAK_RE = /^(\s*(?:[-*+]|\d+[.)])\s+\[(.)\]\s?)(.*)$/;
/* Markdown-link "[tekst](url)" wordt "tekst", zodat een lange URL het paneel niet oprekt */
function mdLinkTekst(s) { return s.replace(/\[([^\[\]]+)\]\((?:[^()\s]|\([^)]*\))*\)/g, "$1"); }
/* Taaktekst zonder Tasks-metadata, zoals de kopregel in het projectsjabloon */
function taakTekst(regel) {
  const o = ontleed(regel);
  return linkTekst(mdLinkTekst(o ? o.tekst : regel)).trim();
}
/* Een taakregel in delen: kop "- [ ] ", tekst, staart met Tasks-iconen, blokverwijzing ^id */
function ontleed(ruw) {
  const m = String(ruw).match(TAAK_RE);
  if (!m) return null;
  let rest = m[3].replace(/\s+$/, ""), blok = "";
  const b = rest.match(/\s\^[\w-]+$/);
  if (b) { blok = b[0]; rest = rest.slice(0, b.index); }
  const i = rest.search(META);
  const tekst = i < 0 ? rest : rest.slice(0, i), staart = i < 0 ? "" : rest.slice(i);
  const prio = (staart.match(/[🔺⏫🔼🔽⏬]/u) || [])[0] || "";
  const datum = (staart.match(/📅\s*(\d{4}-\d{2}-\d{2})/u) || [])[1] || "";
  return { kop: m[1], status: m[2], tekst, staart, blok, prio, datum };
}
/* Nieuwe regel met andere tekst, prio of datum. De rest van de regel blijft precies staan. */
function bouwRegel(ruw, w) {
  const o = ontleed(ruw);
  if (!o) return ruw;
  let staart = o.staart;
  if (w.prio !== undefined && w.prio !== o.prio) {
    staart = staart.replace(PRIO_RE, "");
    if (w.prio) staart = " " + w.prio + staart;
  }
  if (w.datum !== undefined && w.datum !== o.datum) {
    if (o.datum) staart = w.datum ? staart.replace(/📅\s*\d{4}-\d{2}-\d{2}/u, "📅 " + w.datum) : staart.replace(/\s*📅\s*\d{4}-\d{2}-\d{2}/u, "");
    else if (w.datum) staart = staart + " 📅 " + w.datum;
  }
  const tekst = (w.tekst !== undefined ? String(w.tekst).replace(/\s*\n\s*/g, " ") : o.tekst).trim();
  return o.kop + tekst + staart + o.blok;
}
/* Wat een wijziging doet, in gewone woorden */
function beschrijf(oud, nieuw) {
  const a = ontleed(oud), b = ontleed(nieuw);
  if (!a || !b) return "regel wijzigen";
  const uit = [];
  if (a.status !== b.status) uit.push(b.status === "x" ? "afvinken" : b.status === " " ? "terug naar open" : "status " + b.status);
  if (a.tekst.trim() !== b.tekst.trim()) uit.push("tekst");
  if (a.prio !== b.prio) uit.push(b.prio ? "prio " + b.prio : "prio weg");
  if (a.datum !== b.datum) uit.push(b.datum ? "datum " + kortDatum(leesDatum(b.datum)) : "datum weg");
  return uit.join(", ") || "regel wijzigen";
}
/* Taken in een tekst, buiten frontmatter en codeblokken. Status uit de regel zelf. */
function takenUitTekst(tekst) {
  const regels = tekst.split("\n"), uit = [];
  let i = 0, code = null;
  if (regels[0] === "---") { const e = regels.indexOf("---", 1); if (e > 0) i = e + 1; }
  for (; i < regels.length; i++) {
    const r = regels[i], f = r.match(/^\s*(```+|~~~+)/);
    if (f) { if (!code) code = f[1][0]; else if (f[1][0] === code) code = null; continue; }
    if (code) continue;
    const m = r.match(TAAK_RE);
    if (m) uit.push({ status: m[2], ruw: r, regel: i + 1 });
  }
  return uit;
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
/* Terug naar open: [ ] en de datum van afvinken of vervallen eruit */
function heropenRegel(ruw) {
  if (!/^\s*(?:[-*+]|\d+[.)])\s+\[[xX-]\]/.test(ruw)) return { fout: "Deze taak is niet afgevinkt." };
  return { nieuw: ruw.replace(/^(\s*(?:[-*+]|\d+[.)])\s+)\[[xX-]\]/, "$1[ ]").replace(/\s*[✅❌]\s*\d{4}-\d{2}-\d{2}/gu, "") };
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

/* Een open voorstel: "- [?] ... Antwoord:" met niets erachter */
const isOpenVoorstel = ruw => /^\s*[-*]\s+\[\?\]/.test(ruw) && /Antwoord:\s*$/.test(ruw);
/* Tekst van een voorstel om te tonen: zonder vakje en zonder "Antwoord:" */
function voorstelTekst(ruw) {
  return linkTekst(mdLinkTekst(ruw.replace(/^\s*[-*]\s+\[.\]\s*/, "").replace(/\s*Antwoord:\s*$/, ""))).trim();
}
/* Antwoord in de regel: status y, n of ? en tekst achter "Antwoord:" */
function beantwoord(ruw, status, tekst) {
  return ruw.replace(/^(\s*[-*]\s+)\[\?\]/, "$1[" + status + "]").replace(/Antwoord:\s*$/, tekst ? "Antwoord: " + tekst : "Antwoord:");
}
/* Lead naar of uit Geen vervolg: de note gaat naar de submap Afgerond van Salesfunnel en terug */
function leadPlan(pad, nieuw) {
  const d = pad.split("/"), naam = d.pop(), inAfgerond = d[d.length - 1] === "Afgerond";
  if (nieuw === GEEN_VERVOLG && !inAfgerond) { const naar = d.concat("Afgerond", naam).join("/"); return { van: pad, naar, nieuwPad: naar, vanMap: d[d.length - 1], naarMap: "Afgerond" }; }
  if (nieuw !== GEEN_VERVOLG && inAfgerond) { const naar = d.slice(0, -1).concat(naam).join("/"); return { van: pad, naar, nieuwPad: naar, vanMap: "Afgerond", naarMap: d[d.length - 2] }; }
  return null;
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
    this.rij = [];       /* taakwijzigingen die klaarstaan: {pad, regel, oud, nieuw, project} */
    this.bewerk = null;  /* taak die open staat om te bewerken */
    this.klaarOpen = false;
    this.toonRegels = false;
  }
  getViewType() { return VIEW; }
  getDisplayText() { return "Projectbord"; }
  getIcon() { return "kanban-square"; }

  async onOpen() {
    this.contentEl.addClass("kpb");
    try { await this.ververs(); } catch (e) { this.toonFout(e); }
    /* Tijdens het bewerken van een taak niet hertekenen: dan zou het invulveld verdwijnen. Daarna alsnog. */
    const later = () => {
      clearTimeout(this.bezig);
      this.bezig = setTimeout(() => {
        if (this.bewerk || this.antwoordVeld) { this.uitgesteld = true; return; }
        this.ververs().catch(e => this.toonFout(e));
      }, 300);
    };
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

  /* Taken van één note, met de tekst van de regel. De status komt uit de regel zelf: de metadata-cache
     loopt na het wegschrijven soms even achter, en dan bleef een afgevinkte taak open staan.
     De metadata dient alleen als snelle voorselectie. Gecachet op mtime, zodat verversen snel blijft. */
  async takenVan(f) {
    this.cache = this.cache || new Map();
    const c = this.cache.get(f.path), mtime = f.stat ? f.stat.mtime : 0;
    if (c && c.mtime === mtime && mtime) return c.taken;
    const meta = this.app.metadataCache.getFileCache(f);
    if (meta && !((meta.listItems || []).some(li => li.task !== undefined))) return [];
    const taken = takenUitTekst(await this.app.vault.cachedRead(f))
      .map(t => Object.assign(t, { tekst: taakTekst(t.ruw), file: f }));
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
    /* Taken met een teken, zoals 🧳, en open voorstellen "- [?] ... Antwoord:", uit de hele kluis behalve Archive */
    const tekens = [...new Set(projecten.map(p => p.fm.teken).filter(Boolean).map(String))];
    const metTeken = {}, voorstellen = [];
    for (const f of alle) {
      if (/ARCHIVE\//i.test(f.path)) continue;
      for (const t of await this.takenVan(f)) {
        for (const k of tekens) if (t.ruw.includes(k)) (metTeken[k] = metTeken[k] || []).push(t);
        if (t.status === "?" && isOpenVoorstel(t.ruw) && !GEEN_VOORSTEL.test(f.path)) voorstellen.push(t);
      }
    }
    /* Een voorstel hoort bij elke note waar het naar linkt, en bij de note waar het in staat */
    const perNote = new Map();
    for (const v of voorstellen) {
      const doelen = new Set([v.file.path]);
      for (const m of v.ruw.matchAll(/\[\[([^\]|#]+)/g)) { const d = app.metadataCache.getFirstLinkpathDest(m[1].trim(), v.file.path); if (d) doelen.add(d.path); }
      for (const d of doelen) (perNote.get(d) || perNote.set(d, []).get(d)).push(v);
    }
    const voorstellenVan = bestanden => { const s = new Set(); for (const b of bestanden) for (const v of perNote.get(b.path) || []) s.add(v); return [...s]; };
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
        file: f, naam: f.basename, soort, fm, voorstellen: voorstellenVan([f, ...this.mapOfNote(f)]),
        status: KOLOMMEN.includes(fm.status) ? fm.status : (fm.status || "Zonder status"),
        deadline: leesDatum(fm.deadline),
        organisatie: linkTekst(fm.organisatie),
        taken: lijst, open: open.length, volgende: open.length ? open[0].tekst : "",
        bijgewerkt: leesDatum(fm.updated),
      });
    }
    /* Leads: notes met type lead in Salesfunnel, ook in de submap Afgerond */
    this.leads = [];
    for (const f of alle) {
      if (!isLeadPad(f.path)) continue;
      const cache = app.metadataCache.getFileCache(f), fm = cache && cache.frontmatter;
      if (!fm || fm.type !== "lead") continue;
      const taken = await this.takenVan(f), open = taken.filter(isOpen);
      const kans = fm.slagingskans === "" || fm.slagingskans == null ? null : Number(fm.slagingskans);
      this.leads.push({
        file: f, naam: f.basename.replace(/^Lead - /, ""), soort: "Lead", fm, lead: true,
        status: fm.fase || "Zonder fase", kans: isNaN(kans) ? null : kans,
        organisatie: linkTekst(fm.organisatie), volgendeActie: linkTekst(fm.volgende_actie || ""),
        taken, open: open.length, volgende: open.length ? open[0].tekst : "",
        bijgewerkt: leesDatum(fm.updated), voorstellen: voorstellenVan([f]),
      });
    }
    return uit;
  }
  /* Project of lead op pad */
  vind(pad) { return this.projecten.find(x => x.file.path === pad) || (this.leads || []).find(x => x.file.path === pad) || null; }

  async ververs() {
    this.projecten = await this.verzamel();
    if (this.gekozen && !this.vind(this.gekozen)) this.gekozen = null;
    this.teken();
  }

  teken() {
    const root = this.contentEl;
    /* Bewaar de scrollstand, zodat het bord niet naar boven springt bij een klik in het paneel */
    /* Ook het paneel en het bord houden hun eigen scrollstand: een klik op een vinkje laat de lijst staan */
    const y = root.scrollTop || 0;
    const stand = [".kpb-paneel", ".kpb-links"].map(s => { const e = root.querySelector(s); return e ? e.scrollTop : 0; });
    this.tekenInhoud(root);
    root.scrollTop = y;
    [".kpb-paneel", ".kpb-links"].forEach((s, i) => { const e = root.querySelector(s); if (e) e.scrollTop = stand[i]; });
    const veld = root.querySelector(".kpb-bewerk input[type=text], .kpb-bewerk textarea");
    if (veld && this.bewerk && this.bewerk.focus) { veld.focus(); this.bewerk.focus = false; }
    if (this.uitgesteld && !this.bewerk && !this.antwoordVeld) { this.uitgesteld = false; setTimeout(() => this.ververs().catch(e => this.toonFout(e)), 0); }
    if (this.focusAntwoord) { const a = root.querySelector(".kpb-voorstellen .kpb-bewerk textarea"); if (a && document.activeElement !== a) a.focus(); this.focusAntwoord = false; }
  }

  tekenInhoud(root) {
    root.empty ? root.empty() : (root.innerHTML = "");
    const kop = el("div", "kpb-kop", null, root);
    el("h2", "kpb-titel", "Projectbord", kop);
    const tabs = el("div", "kpb-tabs", null, kop);
    tabs.setAttribute("role", "tablist");
    for (const [k, l] of [["bord", "Bord"], ["funnel", "Funnel"], ["lijst", "Lijst"]]) {
      const b = el("button", "kpb-tab", l, tabs);
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(this.weergave === k));
      b.onclick = () => { this.weergave = k; this.teken(); };
    }
    /* Wisselen per soort. De keuze blijft bewaard op dit apparaat zolang Obsidian open is. */
    const soortKeus = this.plugin && this.plugin.soort || "Alle";
    const st = el("div", "kpb-tabs kpb-soorten" + (this.weergave === "funnel" ? " is-verborgen" : ""), null, kop);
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
    const dicht = this.paneelDicht && !this.wacht && !this.rij.length && !this.koppel;
    const pk = el("button", "kpb-paneelknop", dicht ? "Paneel tonen" : "Paneel verbergen", kop);
    pk.setAttribute("aria-expanded", String(!dicht));
    pk.onclick = () => { this.paneelDicht = !dicht; this.teken(); };

    const romp = el("div", "kpb-romp", null, root);
    const links = el("div", "kpb-links", null, romp);
    if (this.weergave === "bord") this.tekenBord(links);
    else if (this.weergave === "funnel") this.tekenFunnel(links);
    else this.tekenLijst(links);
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

  /* Funnelbord: leads met fase als kolommen, binnen een kolom op slagingskans, leeg onderaan */
  tekenFunnel(ouder) {
    const bord = el("div", "kpb-bord kpb-funnel", null, ouder);
    const leads = this.leads || [];
    const extra = [...new Set(leads.map(p => p.status).filter(s => !FASES.includes(s)))];
    for (const kol of [...FASES, ...extra]) {
      const items = leads.filter(p => p.status === kol)
        .sort((a, b) => (b.kans == null ? -1 : b.kans) - (a.kans == null ? -1 : a.kans) || a.naam.localeCompare(b.naam));
      const k = el("div", "kpb-kolom", null, bord);
      k.dataset.status = kol; k.dataset.sleutel = "fase";
      const h = el("div", "kpb-kolomkop", null, k);
      el("span", null, kol, h);
      el("span", "kpb-aantal", String(items.length), h);
      /* Geen vervolg is lang: ingeklapt, tenzij je hem opent of er een gekozen lead in staat */
      if (kol === GEEN_VERVOLG && items.length && !this.toonGeenVervolg && !items.some(p => p.file.path === this.gekozen)) {
        el("button", "kpb-linkknop", "Toon " + items.length + " leads", k).onclick = () => { this.toonGeenVervolg = true; this.teken(); };
        continue;
      }
      for (const p of items) this.tekenKaart(k, p);
    }
  }

  tekenKaart(ouder, p) {
    const c = el("div", "kpb-kaart" + (p.file.path === this.gekozen ? " is-gekozen" : ""), null, ouder);
    c.tabIndex = 0;
    el("div", "kpb-kaartnaam", p.naam, c);
    const r = el("div", "kpb-meta", null, c);
    if (p.lead) {
      el("span", "kpb-pil", p.kans == null ? "kans ?" : p.kans + "%", r);
      if (p.organisatie) el("span", null, p.organisatie, r);
    } else {
      el("span", "kpb-pil", p.soort, r);
      const [cls, t] = this.deadlineLabel(p);
      el("span", cls, t, r);
      if (p.organisatie) el("div", "kpb-org", p.organisatie, c);
    }
    const o = el("div", "kpb-meta", null, c);
    el("span", null, p.open + (p.open === 1 ? " open taak" : " open taken"), o);
    if (p.voorstellen && p.voorstellen.length) el("span", "kpb-voorstelpil", p.voorstellen.length + (p.voorstellen.length === 1 ? " voorstel" : " voorstellen"), o);
    if (p.lead && p.volgendeActie) el("div", "kpb-volgende", "Actie: " + p.volgendeActie, c);
    else if (p.volgende) el("div", "kpb-volgende", "Volgende: " + p.volgende, c);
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
        /* Funnel breder dan het scherm: bij de rand schuift hij mee */
        const sc = c.closest(".kpb-funnel");
        if (sc) { const rr = sc.getBoundingClientRect(); if (ev.clientX > rr.right - 50) sc.scrollLeft += 25; else if (ev.clientX < rr.left + 50) sc.scrollLeft -= 25; }
        this.contentEl.querySelectorAll(".kpb-kolom").forEach(k => k.classList.remove("is-doel"));
        const onder = document.elementFromPoint(ev.clientX, ev.clientY);
        doel = onder && onder.closest(".kpb-kolom");
        if (doel && (p.lead ? doel.dataset.sleutel === "fase" && FASES.includes(doel.dataset.status) : !doel.dataset.sleutel && KOLOMMEN.includes(doel.dataset.status))) doel.classList.add("is-doel"); else doel = null;
      };
      const los = () => {
        document.removeEventListener("pointermove", beweeg);
        document.removeEventListener("pointerup", los);
        if (!spook) { this.kies(p); return; }
        spook.remove(); c.classList.remove("is-opgetild");
        if (doel && doel.dataset.status !== p.status) this.stel(p, p.lead ? { fase: doel.dataset.status } : { status: doel.dataset.status });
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
    if (zet.fase && p.lead) {
      plan = leadPlan(p.file.path, zet.fase);
      if (plan && this.app.vault.getAbstractFileByPath(plan.naar)) { this.wacht = null; this.melding = "Op " + plan.naar + " staat al een note. Er verandert niets."; this.gekozen = p.file.path; this.teken(); return; }
    }
    if (!rijen.length && !(plan && plan.van)) { this.wacht = null; this.melding = "Er verandert niets."; this.teken(); return; }
    this.gekozen = p.file.path;
    this.melding = plan && plan.alleenEigenschap ? plan.fout : null;
    this.wacht = { pad: p.file.path, zet, rijen, plan: plan && plan.van ? plan : null,
      terug: Object.fromEntries(Object.keys(zet).map(k => [k, p.fm[k] == null ? "" : String(p.fm[k])])) };
    this.laatste = null;
    this.teken();
  }

  /* De regel zoals hij wordt als alles wat klaarstaat is weggeschreven */
  inRij(t) { return this.rij.find(i => i.pad === t.file.path && i.regel === t.regel) || null; }
  huidig(t) { const i = this.inRij(t); return i ? i.nieuw : t.ruw; }

  /* Taakwijziging klaarzetten, nog niets geschreven. Een tweede wijziging op dezelfde regel bouwt voort
     op de eerste. Komt de regel weer op het origineel uit, dan valt hij uit de rij. */
  zetInRij(p, t, nieuw) {
    const i = this.rij.findIndex(x => x.pad === t.file.path && x.regel === t.regel);
    if (i >= 0) {
      if (nieuw === this.rij[i].oud) this.rij.splice(i, 1);
      else this.rij[i].nieuw = nieuw;
    } else if (nieuw !== t.ruw) {
      this.rij.push({ pad: t.file.path, regel: t.regel, oud: t.ruw, nieuw, project: p.naam });
    }
    this.melding = null;
    this.teken();
  }

  /* Vinkje: open wordt afgevinkt, afgevinkt of vervallen wordt weer open. Alles via de rij. */
  vink(p, t) {
    const nu = this.huidig(t), o = ontleed(nu);
    const r = o && (o.status === " " || o.status === "/") ? afvinkRegel(nu, isoDatum(vandaag())) : heropenRegel(nu);
    if (r.fout) { this.melding = r.fout; this.gekozen = p.file.path; return this.teken(); }
    this.zetInRij(p, t, r.nieuw);
  }

  /* Bewerken: tekst, datum en prio in een klein formulier in de lijst */
  openBewerk(p, t) {
    const o = ontleed(this.huidig(t));
    if (!o) return;
    this.bewerk = { pad: t.file.path, regel: t.regel, tekst: o.tekst.trim(), datum: o.datum, prio: o.prio, focus: true };
    this.teken();
  }
  sluitBewerk() {
    this.bewerk = null;
    if (this.uitgesteld) { this.uitgesteld = false; this.ververs().catch(e => this.toonFout(e)); }
    else this.teken();
  }
  bewaarBewerk(p, t) {
    const b = this.bewerk;
    if (!b) return;
    if (!b.tekst.trim()) { this.melding = "Een taak zonder tekst schrijf ik niet weg. Vink hem af of laat de tekst staan."; return this.teken(); }
    const nieuw = bouwRegel(this.huidig(t), { tekst: b.tekst, datum: b.datum, prio: b.prio });
    this.bewerk = null;
    this.zetInRij(p, t, nieuw);
    if (this.uitgesteld) { this.uitgesteld = false; this.ververs().catch(e => this.toonFout(e)); }
  }

  /* Regels wegschrijven: per note in één keer, en per regel alleen als hij nog precies zo staat.
     Staat de regel op een andere plek, maar komt hij er precies één keer in voor, dan telt die plek. */
  async schrijfRegels(lijst) {
    const app = this.app, gedaan = [], mislukt = [];
    const perNote = new Map();
    for (const w of lijst) (perNote.get(w.pad) || perNote.set(w.pad, []).get(w.pad)).push(w);
    for (const [pad, items] of perNote) {
      const f = app.vault.getAbstractFileByPath(pad);
      if (!(f instanceof TFile)) { mislukt.push(...items); continue; }
      const hier = [], nietHier = [];
      try {
        await app.vault.process(f, tekst => {
          const regels = tekst.split("\n");
          hier.length = 0; nietHier.length = 0;
          for (const w of items) {
            let i = w.regel - 1;
            if (regels[i] !== w.oud) {
              const plekken = regels.reduce((a, r, k) => (r === w.oud ? a.concat(k) : a), []);
              i = plekken.length === 1 ? plekken[0] : -1;
            }
            if (i < 0) { nietHier.push(w); continue; }
            regels[i] = w.nieuw;
            hier.push(Object.assign({}, w, { regel: i + 1 }));
          }
          return regels.join("\n");
        });
        gedaan.push(...hier); mislukt.push(...nietHier);
      } catch (e) {
        mislukt.push(...items);
        console.error("Koos projectbord", e);
      }
      this.cache && this.cache.delete(pad);
    }
    return { gedaan, mislukt };
  }

  /* Na de klik op Wegschrijven in het blok: eerst een eigenschap die klaarstaat, dan alle regels.
     Hoort het bij een voorstel, dan krijgt het voorstel daarna [y] en "Uitgevoerd ... door projectbord",
     zodat de agent die het voorstel deed hem overslaat. Alleen als alles lukte. */
  async schrijfAlles() {
    const k = this.koppel;
    const eigen = this.rij.filter(w => !w.voorstel);
    if (k && !eigen.length && !this.wacht) { this.melding = "Zet eerst de wijziging klaar die bij dit voorstel hoort: een taak, de status, de deadline of de fase."; return this.teken(); }
    const wat = eigen.map(w => beschrijf(w.oud, w.nieuw) + " " + taakTekst(w.nieuw));
    let ok = true;
    /* Er staat steeds één Weggeschreven-blok: dat van deze keer */
    if (!this.wacht) this.laatste = null;
    this.laatsteTaken = null;
    if (this.wacht) {
      const w = this.wacht;
      wat.unshift(w.rijen.map(r => r.nieuw).join(", ") + (w.plan ? ", naar " + w.plan.naarMap : "") + " in " + w.pad.split("/").pop().replace(/\.md$/, ""));
      ok = await this.schrijf(true);
    }
    const r = await this.schrijfRegels(this.rij);
    if (k) {
      if (ok && !r.mislukt.length) {
        const v = k.v, nieuw = beantwoord(v.ruw, "y", "ja, in het projectbord. Uitgevoerd " + isoDatum(vandaag()) + " door projectbord: " + wat.join("; "));
        const r2 = await this.schrijfRegels([{ pad: v.file.path, regel: v.regel, oud: v.ruw, nieuw, voorstel: true, wat: "uitgevoerd", project: k.project }]);
        r.gedaan.push(...r2.gedaan); r.mislukt.push(...r2.mislukt);
      } else r.mislukt.push({ oud: k.v.ruw, voorstel: true });
    }
    this.rij = []; this.koppel = null;
    if (r.gedaan.length) {
      this.laatsteTaken = r.gedaan.map(w => ({ pad: w.pad, regel: w.regel, oud: w.nieuw, nieuw: w.oud, project: w.project, voorstel: w.voorstel, wat: w.voorstel ? "terug naar open" : undefined }));
      new Notice("Weggeschreven: " + r.gedaan.length + (r.gedaan.length === 1 ? " regel" : " regels"));
    }
    const fout = r.mislukt.filter(w => !w.voorstel), vFout = r.mislukt.some(w => w.voorstel);
    this.melding = [fout.length ? (fout.length === 1 ? "Eén regel" : fout.length + " regels") +
      " stond intussen anders in de note. Daar is niets geschreven: " + fout.map(w => taakTekst(w.oud)).join("; ") : "",
      vFout ? "Het voorstel staat nog open, omdat niet alles lukte." : "", ok ? "" : (this.melding || "")].filter(Boolean).join(" ") || null;
    await this.ververs();
  }
  /* Oude naam, voor de knop en de tests */
  schrijfRij() { return this.schrijfAlles(); }

  /* Voorstel beantwoorden: komt als regel in de rij, nog niets geschreven */
  zetAntwoord(p, v, status, tekst, wat) {
    const nieuw = beantwoord(v.ruw, status, tekst);
    this.rij = this.rij.filter(w => !(w.pad === v.file.path && w.regel === v.regel));
    this.rij.push({ pad: v.file.path, regel: v.regel, oud: v.ruw, nieuw, project: p.naam, voorstel: true, wat });
    if (this.koppel && this.koppel.v === v) this.koppel = null;
    this.antwoordVeld = null; this.melding = null;
    this.teken();
  }
  /* Ja, hier uitvoeren: de wijzigingen die je nu klaarzet horen bij dit voorstel */
  koppelVoorstel(p, v) {
    this.rij = this.rij.filter(w => !(w.pad === v.file.path && w.regel === v.regel));
    this.koppel = { v, project: p.naam };
    this.antwoordVeld = null; this.melding = null;
    this.teken();
  }

  /* Terugzetten na wegschrijven: de omgekeerde wijzigingen komen weer in de rij, ook weer met Wegschrijven */
  terugTaken() {
    const l = this.laatsteTaken; if (!l) return;
    for (const w of l) {
      const f = this.app.vault.getAbstractFileByPath(w.pad);
      if (!f) continue;
      const t = { file: f, regel: w.regel, ruw: w.oud };
      if (!this.inRij(t)) this.rij.push(Object.assign({}, w));
    }
    this.laatsteTaken = null;
    this.teken();
  }

  /* Na de klik op Wegschrijven bij een eigenschap */
  async schrijf(stil) {
    const w = this.wacht; if (!w) return true;
    if (this.koppel && !stil) return this.schrijfAlles();
    const app = this.app, f = app.vault.getAbstractFileByPath(w.pad);
    let ok = false;
    if (!(f instanceof TFile)) { this.melding = "De note is verplaatst of weg. Er is niets geschreven."; this.wacht = null; if (!stil) await this.ververs(); return false; }
    if (w.plan && app.vault.getAbstractFileByPath(w.plan.naar)) {
      this.melding = "Op " + w.plan.naar + " staat al iets. Er is niets geschreven."; this.wacht = null; if (!stil) this.teken(); return false;
    }
    try {
      await app.fileManager.processFrontMatter(f, fm => {
        for (const [k, v] of Object.entries(w.zet)) { if (v === "" && k === "afgerond") delete fm[k]; else fm[k] = v === "" ? null : k === "slagingskans" && /^\d+$/.test(v) ? Number(v) : v; }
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
      if (!stil) this.laatsteTaken = null;
      ok = true;
      new Notice("Weggeschreven: " + f.basename);
    } catch (e) {
      this.melding = "Wegschrijven mislukte: " + (e && e.message ? e.message : e) + ". Kijk de note na.";
    }
    this.wacht = null;
    if (!stil) await this.ververs();
    return ok;
  }

  /* Blok met de taakwijzigingen die klaarstaan. Blijft bovenaan het paneel staan bij scrollen. */
  tekenRij(ouder) {
    const k = this.koppel;
    if (!this.rij.length && !k) return;
    const blok = el("div", "kpb-wacht kpb-rijblok", null, ouder);
    const n = this.rij.length;
    if (k) {
      const kb = el("div", "kpb-koppel", null, blok);
      el("b", null, "Voorstel uitvoeren: ", kb);
      kb.appendChild(document.createTextNode(voorstelTekst(k.v.ruw).slice(0, 160) + (voorstelTekst(k.v.ruw).length > 160 ? "…" : "")));
      el("div", "kpb-noot", "Zet hieronder de wijziging klaar: vink een taak, bewerk hem, of kies status, deadline of fase. Bij Wegschrijven krijgt het voorstel ja en Uitgevoerd.", kb);
      el("button", "kpb-linkknop", "Niet meer koppelen", kb).onclick = () => { this.koppel = null; this.teken(); };
    }
    el("div", "kpb-wachtkop", n ? "Nog niet weggeschreven, " + n + (n === 1 ? " regel" : " regels") : "Nog niets klaargezet", blok);
    const ul = el("ul", "kpb-rijlijst", null, blok);
    for (const w of this.rij) {
      const li = el("li", null, null, ul);
      const t = el("div", "kpb-rijtekst", null, li);
      el("b", null, (w.voorstel ? "voorstel " + w.wat : beschrijf(w.oud, w.nieuw)) + ": ", t);
      const tx = w.voorstel ? voorstelTekst(w.oud) : taakTekst(w.nieuw);
      t.appendChild(document.createTextNode(tx.length > 140 ? tx.slice(0, 140) + "…" : tx));
      if (w.project && w.project !== (this.vind(this.gekozen) || {}).naam) el("span", "kpb-bron", w.project, t);
      const x = el("button", "kpb-weg", "×", li);
      x.title = "Deze wijziging weghalen";
      x.setAttribute("aria-label", "Weghalen: " + taakTekst(w.nieuw));
      x.onclick = () => { this.rij = this.rij.filter(y => y !== w); this.teken(); };
      if (this.toonRegels) {
        const pre = el("div", "kpb-diff", null, li);
        el("div", "kpb-min", "- " + w.oud.trim(), pre);
        el("div", "kpb-plus", "+ " + w.nieuw.trim(), pre);
      }
    }
    const kn = el("div", "kpb-knoppen", null, blok);
    el("button", "mod-cta", n > 1 ? "Wegschrijven (" + n + ")" : "Wegschrijven", kn).onclick = () => this.schrijfAlles();
    el("button", null, "Alles annuleren", kn).onclick = () => { this.rij = []; this.koppel = null; this.melding = null; this.teken(); };
    const r = el("button", "kpb-linkknop", this.toonRegels ? "Verberg regels" : "Toon regels", kn);
    r.onclick = () => { this.toonRegels = !this.toonRegels; this.teken(); };
  }

  /* Open voorstellen bij dit project of deze lead, met ja, nee of een eigen antwoord */
  tekenVoorstellen(ouder, p) {
    const lijst = p.voorstellen || [];
    if (!lijst.length) return;
    const blok = el("div", "kpb-voorstellen", null, ouder);
    el("h4", null, "Voorstellen, " + lijst.length, blok);
    const ul = el("ul", "kpb-vlijst", null, blok);
    for (const v of lijst) {
      const sleutel = v.file.path + ":" + v.regel;
      const inRij = this.rij.find(w => w.pad === v.file.path && w.regel === v.regel);
      const gekoppeld = this.koppel && this.koppel.v === v;
      const li = el("li", (inRij ? "is-gewijzigd" : "") + (gekoppeld ? " is-gekoppeld" : ""), null, ul);
      const open = this.openVoorstel === sleutel;
      const t = el("div", "kpb-vtekst" + (open ? " is-open" : ""), voorstelTekst(v.ruw), li);
      t.title = open ? "Klik om in te klappen" : "Klik om alles te lezen";
      t.onclick = () => { this.openVoorstel = open ? null : sleutel; this.teken(); };
      const m = el("div", "kpb-taakmeta", null, li);
      el("span", "kpb-bron", v.file.basename, m);
      if (inRij) el("span", "kpb-vstaat", "klaargezet: " + inRij.wat, m);
      if (gekoppeld) el("span", "kpb-vstaat", "wordt uitgevoerd", m);
      const av = this.antwoordVeld;
      if (av && av.sleutel === sleutel) {
        const f = el("div", "kpb-bewerk", null, li);
        const tx = el("textarea", null, null, f);
        tx.rows = 2; tx.value = av.tekst || ""; tx.setAttribute("aria-label", av.soort === "nee" ? "Reden van nee" : "Antwoord");
        tx.placeholder = av.soort === "nee" ? "Reden, mag leeg: te groot, locatie, past niet, timing of al bekend" : "Je antwoord";
        tx.oninput = () => { av.tekst = tx.value; };
        const zet = () => av.soort === "nee" ? this.zetAntwoord(p, v, "n", (av.tekst || "").trim(), "nee") :
          (av.tekst || "").trim() ? this.zetAntwoord(p, v, "?", av.tekst.trim().replace(/\s*\n\s*/g, " "), "antwoord") : null;
        const kk = el("div", "kpb-knoppen", null, f);
        el("button", "mod-cta", "Klaarzetten", kk).onclick = zet;
        el("button", null, "Annuleren", kk).onclick = () => { this.antwoordVeld = null; this.teken(); };
        f.onkeydown = e => { if (e.key === "Escape") { e.preventDefault(); this.antwoordVeld = null; this.teken(); } else if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); av.tekst = tx.value; zet(); } };
        this.focusAntwoord = true;
        continue;
      }
      const kk = el("div", "kpb-knoppen kpb-vknoppen", null, li);
      const hier = el("button", gekoppeld ? null : "mod-cta", gekoppeld ? "Gekoppeld" : "Ja, hier uitvoeren", kk);
      hier.title = "Je zet de wijziging zelf klaar in dit paneel. Bij Wegschrijven krijgt het voorstel ja en Uitgevoerd, zodat de agent hem overslaat.";
      hier.disabled = !!gekoppeld;
      hier.onclick = () => this.koppelVoorstel(p, v);
      const ja = el("button", null, "Ja", kk);
      ja.title = "Akkoord. De agent die het voorstelde voert het uit, zoals nu.";
      ja.onclick = () => this.zetAntwoord(p, v, "y", "", "ja");
      el("button", null, "Nee", kk).onclick = () => { this.antwoordVeld = { sleutel, soort: "nee", tekst: "" }; this.teken(); };
      el("button", null, "Antwoord", kk).onclick = () => { this.antwoordVeld = { sleutel, soort: "tekst", tekst: "" }; this.teken(); };
      if (inRij) el("button", "kpb-linkknop", "Weghalen", kk).onclick = () => { this.rij = this.rij.filter(w => w !== inRij); this.teken(); };
    }
  }

  tekenWijziging(ouder) {
    if (this.melding) el("div", "kpb-melding", this.melding, ouder);
    this.tekenRij(ouder);
    if (!this.rij.length && this.laatsteTaken) {
      const l = this.laatsteTaken, blok = el("div", "kpb-klaar", null, ouder);
      el("div", null, "Weggeschreven: " + l.length + (l.length === 1 ? " regel" : " regels") + ", " + l.map(w => w.voorstel ? "voorstel beantwoord" : beschrijf(w.nieuw, w.oud)).join("; "), blok);
      el("button", null, "Terugzetten", blok).onclick = () => this.terugTaken();
    }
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
      const p = this.vind(l.pad);
      if (p) el("button", null, "Terugzetten", blok).onclick = () => { this.laatste = null; this.stel(p, l.terug); };
    }
  }

  /* Eén taak in de lijst: vinkje, tekst om te bewerken, en de note waar hij staat */
  tekenTaak(ul, p, t) {
    const nu = this.huidig(t), o = ontleed(nu) || { status: t.status };
    const gewijzigd = !!this.inRij(t);
    const klaar = o.status === "x" || o.status === "X" || o.status === "-";
    const li = el("li", (klaar ? "is-klaar" : "") + (gewijzigd ? " is-gewijzigd" : ""), null, ul);
    const b = el("button", "kpb-vink kpb-vinkknop" + (gewijzigd ? " is-wacht" : ""), o.status === "-" ? "–" : klaar ? "✓" : "", li);
    b.setAttribute("aria-label", (klaar ? "Terug naar open: " : "Afvinken: ") + t.tekst);
    b.title = klaar ? "Terug naar open" : "Afvinken";
    b.onclick = () => this.vink(p, t);
    const bw = this.bewerk;
    if (bw && bw.pad === t.file.path && bw.regel === t.regel) return this.tekenBewerk(li, p, t);
    const tk = el("div", "kpb-taaktekst", null, li);
    let tekst = taakTekst(nu);
    if (p.fm.teken) tekst = tekst.split(String(p.fm.teken)).join("").trim();
    el("span", "kpb-taaknaam", tekst, tk);
    const meta = el("span", "kpb-taakmeta", null, tk);
    if (o.prio) el("span", "kpb-prio", o.prio, meta);
    if (o.datum) {
      const d = leesDatum(o.datum), k = dagenTot(d);
      el("span", !klaar && k < 0 ? "kpb-laat" : !klaar && k <= 2 ? "kpb-bijna" : null, "📅 " + kortDatum(d), meta);
    }
    if (t.file && t.file !== p.file) el("span", "kpb-bron", t.file.basename, meta);
    tk.tabIndex = 0;
    tk.title = "Klik om te bewerken";
    tk.onclick = () => this.openBewerk(p, t);
    tk.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); this.openBewerk(p, t); } };
  }

  tekenBewerk(li, p, t) {
    const b = this.bewerk;
    const f = el("div", "kpb-bewerk", null, li);
    const tx = el("textarea", null, null, f);
    tx.value = b.tekst; tx.rows = 2; tx.setAttribute("aria-label", "Taaktekst");
    tx.oninput = () => { b.tekst = tx.value; };
    const r = el("div", "kpb-bewerkrij", null, f);
    const d = el("input", null, null, r);
    d.type = "date"; d.value = b.datum; d.setAttribute("aria-label", "Datum 📅");
    d.onchange = d.oninput = () => { b.datum = d.value; };
    const s = el("select", "dropdown", null, r);
    s.setAttribute("aria-label", "Prio");
    for (const [v, l] of PRIOS) { const op = el("option", null, l, s); op.value = v; op.selected = v === b.prio; }
    s.onchange = () => { b.prio = s.value; };
    const k = el("div", "kpb-knoppen", null, f);
    el("button", "mod-cta", "Klaarzetten", k).onclick = () => this.bewaarBewerk(p, t);
    el("button", null, "Annuleren", k).onclick = () => this.sluitBewerk();
    el("span", "kpb-noot", "Enter zet klaar, Esc annuleert", k);
    const toets = e => {
      if (e.key === "Escape") { e.preventDefault(); this.sluitBewerk(); }
      else if (e.key === "Enter" && !e.shiftKey && (e.target === tx || e.target === d)) { e.preventDefault(); b.tekst = tx.value; b.datum = d.value; this.bewaarBewerk(p, t); }
    };
    f.onkeydown = toets;
  }

  tekenPaneel(ouder) {
    const p = this.vind(this.gekozen);
    if (!p) {
      this.tekenRij(ouder);
      if (this.melding) el("div", "kpb-melding", this.melding, ouder);
      el("p", "kpb-leeg", "Kies een kaart om de eigenschappen en taken van de note te zien.", ouder);
      return;
    }
    el("div", "kpb-paneelnaam", p.naam, ouder);
    el("div", "kpb-pad", p.file.path, ouder);
    el("button", "kpb-knop", "Open note", ouder).onclick = () => this.openNote(p);
    this.tekenWijziging(ouder);
    this.tekenVoorstellen(ouder, p);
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
      } else if (k === "fase" && p.lead) {
        const sel = el("select", "dropdown", null, dd);
        sel.setAttribute("aria-label", "fase");
        for (const s of FASES.includes(p.status) ? FASES : [p.status, ...FASES]) { const o = el("option", null, s, sel); o.value = s; o.selected = s === p.status; }
        sel.disabled = bezet;
        sel.onchange = () => this.stel(p, { fase: sel.value });
      } else if (k === "slagingskans" && p.lead) {
        const inp = el("input", null, null, dd);
        inp.type = "number"; inp.min = "0"; inp.max = "100"; inp.step = "5"; inp.setAttribute("aria-label", "slagingskans");
        inp.value = p.kans == null ? "" : String(p.kans);
        inp.disabled = bezet;
        inp.onchange = () => this.stel(p, { slagingskans: inp.value });
      } else if (k === "deadline") {
        const inp = el("input", null, null, dd);
        inp.type = "date"; inp.setAttribute("aria-label", "deadline");
        inp.value = p.deadline ? String(p.fm.deadline).slice(0, 10) : "";
        inp.disabled = bezet;
        inp.onchange = () => this.stel(p, { deadline: inp.value });
      } else dd.textContent = Array.isArray(v) ? v.map(linkTekst).join(", ") : linkTekst(v);
    }
    if (!p.lead && !("deadline" in p.fm)) {
      el("dt", null, "deadline", dl);
      const inp = el("input", null, null, el("dd", null, null, dl));
      inp.type = "date"; inp.setAttribute("aria-label", "deadline"); inp.disabled = bezet;
      inp.onchange = () => this.stel(p, { deadline: inp.value });
    }
    /* Alleen echte taken: open [ ] en [/], en ingeklapt de afgevinkte [x] en vervallen [-].
       Notities [i], vragen [?] en antwoorden [y] horen niet in deze lijst. */
    ouder = takenBlok;
    const open = p.taken.filter(isOpen), klaar = p.taken.filter(t => /^[xX-]$/.test(t.status));
    const overig = p.taken.length - open.length - klaar.length;
    el("h4", null, "Taken, " + p.open + " open", ouder);
    if (!open.length) el("p", "kpb-leeg", klaar.length ? "Geen open taken." : "Geen taken bij dit project.", ouder);
    const ul = el("ul", "kpb-taken", null, ouder);
    for (const t of open) this.tekenTaak(ul, p, t);
    if (klaar.length) {
      const det = el("details", "kpb-klaarlijst", null, ouder);
      det.open = this.klaarOpen;
      det.ontoggle = () => { this.klaarOpen = det.open; };
      el("summary", null, "Klaar (" + klaar.length + ")", det);
      const ul2 = el("ul", "kpb-taken", null, det);
      for (const t of klaar) this.tekenTaak(ul2, p, t);
    }
    if (overig > 0) el("p", "kpb-noot kpb-overig", overig + (overig === 1 ? " andere regel" : " andere regels") + ", zoals notities [i] en vragen [?], staan alleen in de note.", ouder);
  }

  kies(p) {
    if (this.gekozen !== p.file.path) {
      this.wacht = null; this.melding = null; this.antwoordVeld = null;
      if (this.bewerk) { this.bewerk = null; if (this.uitgesteld) { this.uitgesteld = false; this.gekozen = p.file.path; this.paneelDicht = false; return this.ververs().catch(e => this.toonFout(e)); } }
    }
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
module.exports.__test = { voorstelTekst, beantwoord, leadPlan, soortVan, taakTekst, linkTekst, verhuisPlan, frontmatterDiff, afvinkRegel, heropenRegel, ontleed, bouwRegel, beschrijf, takenUitTekst, BordView };
