"""
Port map: which output ports are in use and which universe/channels feed them.

This module only *describes* the page for static/portmap.js: it finds the
universe-slot inputs, the per-output rows and the controller's own computed End
Address cells, and returns their control indexes (data-i) and Live keys
(data-k). The browser does the arithmetic from the live form values, so the
map previews edits before they're saved. Nothing here changes what is sent to
the controller.

Device rules
  SanDevices E68x (firmware 4.x/5.x manuals):
    * a row is an output group ("1-1 to 1-4" on an E681, "1" on an E6804);
      every output in use in a group gets the same length
    * channels per output = ceil(length / group size) x 3 (DMX/Renard count
      "pixels" of 3 channels too); null pixels don't use channels
    * 510 usable channels per universe; a block that doesn't fit continues in
      the next universe *slot* of the Universe table
  DIYLEDExpress E1.31 Bridge:
    * 6 outputs, one row each; "Channels" is a channel count
    * 512 channels per universe, continuing in the next universe slot

Anything that doesn't match these shapes returns None and no map is drawn.
"""
import re

SLOT_ROW = re.compile(r"^universe(\s+numbers?)?$", re.I)
PACKETS_ROW = re.compile(r"^packets", re.I)


def _find(labels, pattern, cols):
    rx = re.compile(pattern, re.I)
    return [j for j in cols if rx.search(labels[j] or "")]


def _one(labels, pattern, cols):
    hits = _find(labels, pattern, cols)
    return hits[0] if hits else None


def _ctl(cell, ctls, kinds=None):
    for i in cell.ctls():
        c = ctls[i]
        if not c.is_button and (kinds is None or c.kind in kinds):
            return i
    return None


def _slots(r, page):
    """Universe slot table -> list of {i, pk, uni_only} and its table index."""
    for t in page.tables:
        grid, width, heads, data, labels = r.head_info(t)
        rows = [(n, row) for n, row in enumerate(data) if row and SLOT_ROW.match(row[0].text())]
        if not rows:
            continue
        n, row = rows[0]
        if not any(row[j].ctls() for j in range(1, width)):
            continue
        pk_row = next((m for m, rr in enumerate(data) if PACKETS_ROW.match(rr[0].text())), None)
        slots = []
        for j in r._cols(*grid)[1:]:
            i = _ctl(row[j], page.ctls, ("text", "number"))
            if i is None:
                continue
            slots.append({
                "i": i,
                "pk": f"t{t.idx}:{pk_row}:{j}" if pk_row is not None else None,
                "p0": data[pk_row][j].text() if pk_row is not None else "",
                "uniOnly": bool(re.search(r"only", labels[j] or "", re.I)),
            })
        if 2 <= len(slots) <= 32:
            return t.idx, slots
    return None, []


def _outputs(r, page, skip):
    """The output-configuration table: header labels -> column indexes."""
    for t in page.tables:
        if t.idx == skip:
            continue
        grid, width, heads, data, labels = r.head_info(t)
        if not heads or not data:
            continue
        cols = r._cols(*grid)
        cols_l = {j: labels[j] for j in cols}
        su = _one(cols_l, r"^start\b.*universe$", cols)
        sc = _one(cols_l, r"^start\b.*channel$", cols)
        if su is None or sc is None:
            continue
        return t, grid, data, labels, cols
    return None


def describe(r, profile_name: str):
    """Return the port-map description for this page, or None."""
    page = r.p
    name = (profile_name or "").lower()
    if "sandevices" in name:
        kind, per_uni = "sandevices", 510
    elif "e1.31 bridge" in name:
        kind, per_uni = "bridge", 512
    else:
        return None

    slot_table, slots = _slots(r, page)
    if not slots:
        return None
    found = _outputs(r, page, slot_table)
    if not found:
        return None
    t, grid, data, labels, cols = found
    L = {j: labels[j] for j in cols}
    col = lambda rx: _one(L, rx, cols)  # noqa: E731

    c_su, c_sc = col(r"^start\b.*universe$"), col(r"^start\b.*channel$")
    c_eu, c_ec = col(r"^end\b.*universe$"), col(r"^end\b.*channel$")
    groups = []

    if kind == "sandevices":
        c_use, c_type = col(r"in use"), col(r"type")
        c_len, c_grp = col(r"^length"), col(r"group size")
        c_order, c_zz = col(r"color order"), col(r"zigzag")
        c_rev, c_null = _find(L, r"^reverse", cols), _find(L, r"^null pixels", cols)
        if None in (c_use, c_type, c_len):
            return None
        for n, row in enumerate(data):
            lab = row[0].text()
            m = re.fullmatch(r"(\d+)-(\d+)\s+to\s+(\d+)-(\d+)", lab)
            if m and m.group(1) == m.group(3):
                g, a, b = int(m.group(1)), int(m.group(2)), int(m.group(4))
                ports = [f"{g}-{k}" for k in range(a, b + 1)]
            elif re.fullmatch(r"\d+", lab):
                ports = [lab]
            else:
                continue
            if len(ports) > 8:
                return None
            use = _ctl(row[c_use], page.ctls)
            if use is None:
                continue
            ctl = lambda j: _ctl(row[j], page.ctls) if j is not None else None  # noqa: E731
            groups.append({
                "label": lab, "ports": ports,
                "use": use, "type": ctl(c_type), "len": ctl(c_len), "grp": ctl(c_grp),
                "order": ctl(c_order), "zz": ctl(c_zz),
                "su": ctl(c_su), "sc": ctl(c_sc),
                "rev": [ctl(j) for j in c_rev][:len(ports)],
                "nul": [ctl(j) for j in c_null][:len(ports)],
                "eu": f"t{t.idx}:{n}:{c_eu}" if c_eu is not None else None,
                "ec": f"t{t.idx}:{n}:{c_ec}" if c_ec is not None else None,
                "eu0": row[c_eu].text() if c_eu is not None else "",
                "ec0": row[c_ec].text() if c_ec is not None else "",
            })
    else:
        c_proto, c_ch, c_order = col(r"protocol"), col(r"^channels$"), col(r"order")
        if None in (c_proto, c_ch):
            return None
        for n, row in enumerate(data):
            lab = row[0].text()
            if not re.fullmatch(r"\d+", lab):
                continue
            ctl = lambda j: _ctl(row[j], page.ctls) if j is not None else None  # noqa: E731
            if ctl(c_proto) is None or ctl(c_ch) is None or ctl(c_su) is None:
                continue
            groups.append({
                "label": lab, "ports": [lab],
                "proto": ctl(c_proto), "chans": ctl(c_ch), "order": ctl(c_order),
                "su": ctl(c_su), "sc": ctl(c_sc),
                "eu": f"t{t.idx}:{n}:{c_eu}" if c_eu is not None else None,
                "ec": f"t{t.idx}:{n}:{c_ec}" if c_ec is not None else None,
                "eu0": row[c_eu].text() if c_eu is not None else "",
                "ec0": row[c_ec].text() if c_ec is not None else "",
            })

    if not groups:
        return None
    return {"kind": kind, "perUni": per_uni, "slots": slots, "groups": groups}
