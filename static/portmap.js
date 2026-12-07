/* Port map: which outputs are in use and which universe/channels feed them.
   Reads the page's own form controls (so it previews unsaved edits) and never
   submits anything to the controller. Layout rules come from engine/portmap.py. */
(() => {
  const root = document.getElementById("sp-pm");
  const dataEl = document.getElementById("sp-pm-data");
  if (!root || !dataEl) return;
  let D;
  try { D = JSON.parse(dataEl.textContent); } catch (_) { root.remove(); return; }

  const details = root.querySelector("details");
  const body = root.querySelector(".sp-pm-body");
  const sumEl = root.querySelector(".sp-pm-sum");
  const isSan = D.kind === "sandevices";
  const PER = D.perUni;
  const COLORS = 6;
  let labels = Object.assign({}, D.labels || {});
  let editing = false;
  const active = new Set();       // slots whose packet count rose since the last Live update
  const lastPk = new Map();

  // ---- reading the page --------------------------------------------------------
  const ctl = (i) => (i === null || i === undefined) ? null : document.querySelector(`[data-i="${i}"]`);
  const num = (i, d = 0) => { const e = ctl(i); const v = e ? parseInt(e.value, 10) : NaN; return isNaN(v) ? d : v; };
  const on = (i) => { const e = ctl(i); return !!(e && e.checked); };
  const text = (i) => { const e = ctl(i); const o = e && e.selectedOptions && e.selectedOptions[0]; return o ? o.textContent.trim() : ""; };
  const idx = (i) => { const e = ctl(i); return e && e.tagName === "SELECT" ? e.selectedIndex : -1; };
  const dirty = (i) => {
    const e = ctl(i);
    if (!e) return false;
    if (e.type === "checkbox" || e.type === "radio") return e.checked !== e.defaultChecked;
    if (e.tagName === "SELECT") return [...e.options].some((o) => o.selected !== o.defaultSelected);
    return e.value !== e.defaultValue;
  };
  const kText = (k) => { const e = k && document.querySelector(`[data-k="${k}"]`); return e ? e.textContent.trim() : ""; };
  const count = (s) => { const v = parseInt(String(s).replace(/[^\d]/g, ""), 10); return isNaN(v) ? null : v; };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (n) => n.toLocaleString();

  // ---- model -------------------------------------------------------------------
  function model(initial) {
    const slots = D.slots.map((s, k) => ({
      k, n: num(s.i, 0), uniOnly: s.uniOnly, dirty: dirty(s.i),
      packets: s.pk ? count(initial ? s.p0 : (kText(s.pk) || s.p0)) : null,
      segs: [],
    }));
    const groups = D.groups.map((g, gi) => {
      const out = { g, gi, color: gi % COLORS, ports: [], issues: [] };
      const fields = isSan ? [g.use, g.type, g.len, g.grp, g.order, g.zz, g.su, g.sc, ...g.rev, ...g.nul]
                           : [g.proto, g.chans, g.order, g.su, g.sc];
      out.dirty = fields.some(dirty);
      let inUse, per, px, type;
      if (isSan) {
        const u = ctl(g.use);
        inUse = u && u.type === "checkbox" ? (u.checked ? 1 : 0) : Math.max(0, Math.min(num(g.use), g.ports.length));
        const len = Math.max(0, num(g.len));
        const grp = Math.max(1, num(g.grp, 1));
        per = Math.ceil(len / grp) * 3;
        px = len;
        type = text(g.type);
        out.groupSize = grp;
        out.zz = num(g.zz);
        if (!len) inUse = 0;
      } else {
        type = text(g.proto);
        per = Math.max(0, num(g.chans));
        inUse = per > 0 ? 1 : 0;
        px = /2811|gece/i.test(type) ? Math.floor(per / 3) : null;
      }
      out.type = type; out.order = text(g.order); out.per = per; out.px = px; out.inUse = inUse;
      out.hasAddr = g.su !== null && g.su !== undefined && ctl(g.su);
      const slot0 = out.hasAddr ? idx(g.su) : -1;
      let pos = Math.max(0, num(g.sc, 1) - 1);
      g.ports.forEach((name, k) => {
        const p = { name, used: k < inUse, rev: isSan && on(g.rev[k]), nul: isSan ? num(g.nul[k]) : 0, segs: [] };
        if (p.used && out.hasAddr && slot0 >= 0 && per > 0) {
          const a = slot0 * PER + pos, b = a + per - 1;
          pos += per;
          p.from = { s: Math.floor(a / PER), c: (a % PER) + 1 };
          p.to = { s: Math.floor(b / PER), c: (b % PER) + 1 };
          for (let s = p.from.s; s <= p.to.s; s++) {
            const seg = { s, from: s === p.from.s ? p.from.c : 1, to: s === p.to.s ? p.to.c : PER, port: name, color: out.color };
            p.segs.push(seg);
            if (slots[s]) slots[s].segs.push(seg);
          }
          if (p.to.s >= slots.length) p.overflow = true;
        }
        out.ports.push(p);
      });
      const last = [...out.ports].reverse().find((p) => p.to);
      out.end = last ? last.to : null;
      return out;
    });
    return { slots, groups };
  }

  const uniName = (m, s) => (m.slots[s] ? `U${m.slots[s].n}` : `slot ${s + 1}?`);
  const range = (m, p) => {
    if (!p.from) return "";
    if (p.from.s === p.to.s) return `${uniName(m, p.from.s)} ${p.from.c}–${p.to.c}`;
    return `${uniName(m, p.from.s)} ${p.from.c} → ${uniName(m, p.to.s)} ${p.to.c}`;
  };
  const groupTitle = (G) => (G.g.ports.length > 1 ? `Group ${G.g.label.split("-")[0]}` : `Output ${G.g.label}`);
  const portTitle = (G, p) => (G.g.ports.length > 1 ? p.name : `Output ${p.name}`);
  const portRef = (name) => (/-/.test(name) ? name : `Output ${name}`);

  // Cross-check the map's arithmetic against the controller's own End Address,
  // once, on the values as loaded. A mismatch means the map misreads this setup.
  const mismatch = new Map();
  {
    const m = model(true);
    for (const G of m.groups) {
      const eu = count(G.g.eu0), ec = count(G.g.ec0);
      if (!G.end || eu === null || ec === null) continue;
      const mine = m.slots[G.end.s];
      if (!mine || mine.n !== eu || G.end.c !== ec) mismatch.set(G.gi, { eu, ec, mine: `${uniName(m, G.end.s)} ch ${G.end.c}` });
    }
  }

  function issues(m) {
    const out = [];
    const anyDirty = m.groups.some((G) => G.dirty) || m.slots.some((s) => s.dirty);
    for (const [gi, x] of mismatch) {
      out.push(["warn", `${groupTitle(m.groups[gi])}: the controller says it ends at U${x.eu} ch ${x.ec}, but the map worked out ${x.mine}. Trust the controller's numbers; the map may not understand this setup.`]);
    }
    // overflow past the last universe slot
    for (const G of m.groups) for (const p of G.ports) if (p.overflow) {
      out.push(["bad", `${portTitle(G, p)} needs more universes than the ${m.slots.length} slots in the Universe table.`]);
    }
    // two ports on the same channels of the same universe number
    const segs = m.slots.flatMap((s) => s.segs.map((x) => Object.assign({ uni: s.n }, x)));
    const seen = new Set();
    for (let a = 0; a < segs.length; a++) for (let b = a + 1; b < segs.length; b++) {
      const x = segs[a], y = segs[b];
      if (x.port === y.port || x.uni !== y.uni || x.to < y.from || y.to < x.from) continue;
      const key = [x.port, y.port].sort().join("|");
      if (seen.has(key)) continue;
      seen.add(key);
      const lo = Math.max(x.from, y.from), hi = Math.min(x.to, y.to);
      out.push(["warn", `${portRef(x.port)} and ${portRef(y.port)} both use U${x.uni} ch ${lo}–${hi}, so they'll show the same data. Fine if that's intended.`]);
    }
    // the same universe number in more than one slot
    const bySlot = new Map();
    m.slots.forEach((s) => { if (s.n > 0) bySlot.set(s.n, [...(bySlot.get(s.n) || []), s]); });
    for (const [n, list] of bySlot) if (list.length > 1) {
      const used = list.some((s) => s.segs.length);
      out.push([used ? "warn" : "info", `Universe ${n} is listed in ${list.length} slots (${list.map((s) => s.k + 1).join(" and ")})${used ? "; a port uses one of them, so check which slot gets the data" : ""}.`]);
    }
    // groups switched on in this edit: the controller assigns their address on save
    for (const G of m.groups) if (G.inUse && !G.hasAddr) {
      out.push(["info", `${groupTitle(G)} gets its start address after you press its Update button.`]);
    }
    // used universes that have never received a packet
    if (!anyDirty) {
      const quiet = m.slots.filter((s) => s.segs.length && s.packets === 0);
      if (quiet.length) {
        out.push(["info", `No packets received yet on ${quiet.map((s) => "U" + s.n).join(", ")}, which ${quiet.length > 1 ? "feed" : "feeds"} ${[...new Set(quiet.flatMap((s) => s.segs.map((x) => portRef(x.port))))].join(", ")}.`]);
      }
    }
    return out.slice(0, 8);
  }

  // ---- drawing -----------------------------------------------------------------
  function render() {
    const m = model(false);
    const ports = m.groups.reduce((n, G) => n + G.ports.length, 0);
    const used = m.groups.flatMap((G) => G.ports.filter((p) => p.used).map(() => G));
    const px = used.reduce((n, G) => n + (G.px || 0), 0);
    const ch = used.reduce((n, G) => n + G.per, 0);
    const preview = m.groups.some((G) => G.dirty) || m.slots.some((s) => s.dirty);
    sumEl.innerHTML = `${ports} outputs · ${used.length} in use` +
      (px ? ` · ${fmt(px)} px` : "") + ` · ${fmt(ch)} ch` +
      (preview ? ' <span class="sp-pm-tag">Preview · not saved</span>' : "");

    const iss = issues(m);
    const serious = iss.filter(([lvl]) => lvl !== "info").length;
    if (serious) sumEl.insertAdjacentHTML("beforeend", ` <span class="sp-pm-tag sp-pm-tag-w">${serious} to check</span>`);
    const issHtml = iss.length ? `<ul class="sp-pm-iss">${iss.map(([lvl, t]) =>
      `<li class="sp-pm-${lvl}">${esc(t)}</li>`).join("")}</ul>` : "";

    const groupsHtml = m.groups.map((G) => {
      const head = isSan
        ? [G.inUse ? G.type : "", G.inUse ? G.order : "", G.inUse && G.groupSize > 1 ? `groups of ${G.groupSize}` : "",
           G.inUse && G.zz ? `zigzag ${G.zz}` : ""].filter(Boolean).join(" · ")
        : [G.type, G.inUse ? (G.px !== null ? G.order : `${G.per} ch`) : ""].filter(Boolean).join(" · ");
      // A group with nothing in use is one line, unless names are being edited.
      const tiles = (!G.inUse && G.ports.length > 1 && !editing)
        ? `<div class="sp-pm-port sp-pm-off">${G.ports.length} outputs off${G.ports.some((p) => labels[p.name]) ? " · " + esc(G.ports.filter((p) => labels[p.name]).map((p) => labels[p.name]).join(", ")) : ""}</div>`
        : G.ports.map((p) => {
        const name = labels[p.name] || "";
        const nameIn = editing
          ? `<input class="sp-in sp-pm-name" data-port="${esc(p.name)}" value="${esc(name)}" maxlength="40" placeholder="Name (optional)" autocomplete="off">`
          : (name ? `<span class="sp-pm-lbl">${esc(name)}</span>` : "");
        if (!p.used) {
          return `<div class="sp-pm-port sp-pm-off"><b>${esc(G.g.ports.length > 1 ? p.name : "")}</b>${G.g.ports.length > 1 ? " " : ""}off${nameIn}</div>`;
        }
        const size = G.px !== null && G.px !== undefined ? `${fmt(G.px)} px` : `${fmt(G.per)} ch`;
        const badges = [p.rev ? "reversed" : "", p.nul ? `${p.nul} null` : ""].filter(Boolean)
          .map((b) => `<span class="sp-pm-b">${b}</span>`).join("");
        const where = p.from ? esc(range(m, p)) : '<span class="sp-pm-muted">address after Update</span>';
        return `<div class="sp-pm-port sp-pm-c${G.color}${p.overflow ? " sp-pm-over" : ""}">` +
          `${G.g.ports.length > 1 ? `<b>${esc(p.name)}</b> ` : ""}${size} · ${where}${badges}${nameIn}</div>`;
      }).join("");
      return `<div class="sp-pm-group${G.inUse ? "" : " sp-pm-idle"}${G.dirty ? " sp-pm-dirty" : ""}">` +
        `<div class="sp-pm-gh"><span>${esc(groupTitle(G))}</span><span class="sp-pm-gt">${esc(head || (G.inUse ? "" : "not in use"))}</span></div>` +
        `<div class="sp-pm-ports">${tiles}</div></div>`;
    }).join("");

    let split = false;
    const slotsHtml = m.slots.map((s) => {
      let pre = "";
      if (s.uniOnly && !split) { split = true; pre = '<div class="sp-pm-split">Unicast / Art-Net only</div>'; }
      const usedCh = [...s.segs].sort((a, b) => a.from - b.from).reduce((acc, x) => {
        const from = Math.max(x.from, acc.end + 1);
        return { n: acc.n + Math.max(0, x.to - from + 1), end: Math.max(acc.end, x.to) };
      }, { n: 0, end: 0 }).n;   // channels in use, overlaps counted once
      const bars = s.segs.map((x) =>
        `<i class="sp-pm-c${x.color}" style="left:${((x.from - 1) / PER * 100).toFixed(2)}%;width:${(Math.max(1, x.to - x.from + 1) / PER * 100).toFixed(2)}%"></i>`).join("");
      const dot = s.packets === null ? "" : `<span class="sp-pm-dot${active.has(s.k) ? " live" : s.packets > 0 ? " got" : ""}" title="${s.packets === null ? "" : fmt(s.packets) + " packets"}"></span>`;
      const who = [...new Set(s.segs.map((x) => x.port))];
      const title = usedCh ? `${fmt(usedCh)} of ${PER} channels · ${who.join(", ")}` : "No port uses this universe";
      return `${pre}<div class="sp-pm-slot${usedCh ? "" : " sp-pm-free"}" title="${esc(title)}">` +
        `<div class="sp-pm-sh">${dot}<span>U${s.n || "—"}</span><span class="sp-pm-muted">${usedCh ? fmt(usedCh) : "—"}</span></div>` +
        `<div class="sp-pm-bar">${bars}</div></div>`;
    }).join("");

    const canName = !!D.labelsUrl;
    body.innerHTML = issHtml +
      `<div class="sp-pm-groups${m.groups.every((G) => G.g.ports.length === 1) ? " sp-pm-singles" : ""}">${groupsHtml}</div>` +
      `<div class="sp-pm-uh">Universes <span class="sp-pm-muted">(channels used of ${PER}; dot = packets ${active.size ? "arriving" : "received"})</span></div>` +
      `<div class="sp-pm-slots">${slotsHtml}</div>` +
      `<div class="sp-pm-foot"><span class="sp-pm-muted">${isSan
        ? "510 channels per universe; a run that doesn't fit continues in the next universe slot. Null pixels use no channels."
        : "512 channels per universe; a run that doesn't fit continues in the next universe slot."}</span>` +
      (canName ? (editing
        ? `<span class="sp-pm-acts"><button type="button" class="sp-btn sp-btn-2" data-pm="cancel">Cancel</button><button type="button" class="sp-btn" data-pm="save">Save names</button></span>`
        : `<button type="button" class="sp-btn sp-btn-2" data-pm="edit">${Object.keys(labels).length ? "Edit port names" : "Name ports"}</button>`) : "") +
      "</div>";
  }

  // ---- interaction -------------------------------------------------------------
  const toast = (msg) => {
    const t = document.getElementById("sp-toast");
    if (!t) return;
    t.textContent = msg; t.classList.add("on");
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("on"), 2600);
  };
  let queued = false;
  const later = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; if (!editing) render(); }); } };
  document.addEventListener("input", (e) => { if (!root.contains(e.target)) later(); });
  document.addEventListener("change", (e) => { if (!root.contains(e.target)) later(); });
  document.addEventListener("sp:live", () => {
    active.clear();
    D.slots.forEach((s, k) => {
      const v = s.pk ? count(kText(s.pk)) : null;
      if (v !== null && lastPk.has(k) && v > lastPk.get(k)) active.add(k);
      if (v !== null) lastPk.set(k, v);
    });
    later();
  });

  root.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-pm]");
    if (!b) return;
    const act = b.dataset.pm;
    if (act === "edit") { editing = true; render(); const f = root.querySelector(".sp-pm-name"); if (f) f.focus(); return; }
    if (act === "cancel") { editing = false; render(); return; }
    if (act === "save") {
      const next = {};
      root.querySelectorAll(".sp-pm-name").forEach((i) => { if (i.value.trim()) next[i.dataset.port] = i.value.trim(); });
      // keep names of ports not shown right now (e.g. another group size)
      for (const [k, v] of Object.entries(labels)) if (!root.querySelector(`.sp-pm-name[data-port="${CSS.escape(k)}"]`)) next[k] = v;
      b.disabled = true; b.textContent = "Saving…";
      try {
        const r = await fetch(D.labelsUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ labels: next }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.status) throw new Error(j.message || `HTTP ${r.status}`);
        labels = j.labels || next;
        editing = false; render(); toast("Port names saved");
      } catch (err) {
        b.disabled = false; b.textContent = "Save names";
        toast(`Couldn't save names: ${err.message}`);
      }
    }
  });
  root.addEventListener("keydown", (e) => {
    if (e.target.matches(".sp-pm-name") && e.key === "Enter") { e.preventDefault(); const s = root.querySelector('[data-pm="save"]'); if (s) s.click(); }
    if (e.target.matches(".sp-pm-name") && e.key === "Escape") { editing = false; render(); }
  });

  // Open by default on wide screens, closed on phones; remember the choice per device.
  const KEY = "sp-pm-open:" + (D.target || "");
  let open = matchMedia("(min-width: 900px)").matches;
  try { const v = localStorage.getItem(KEY); if (v !== null) open = v === "1"; } catch (_) {}
  details.open = open;
  details.addEventListener("toggle", () => { try { localStorage.setItem(KEY, details.open ? "1" : "0"); } catch (_) {} });

  render();
})();
