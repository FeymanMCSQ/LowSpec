"""Select one coherent record per AppID, platform and tier. Never splice branches."""

import json
from itertools import groupby

# Preserve the locked priority. The structured source has no proven capture
# date. The archive is historical and cannot override a conflicting primary.
PRIORITY = {"steam_full_market": 0, "pc_game_benchmarks": 1, "nik_davis": 2}
FIELDS = ("cpu", "gpu", "ram_mib")


def data_row(source, parsed):
    return (source, *(json.dumps(parsed[k]) if parsed[k] else None for k in ("cpu", "gpu")),
            parsed["ram_mib"], int(parsed["gpu_vram_condition"]), int(parsed["extra_hardware_conditions"]))


def _clean(row):
    _, parsed, evidence = row
    return (not parsed["unresolved_fields"] and not parsed["extra_hardware_conditions"]
            and not parsed["gpu_vram_condition"] and not evidence["versioned"]
            and all(force == "required" and parsed.get("ram_mib" if key == "ram" else key)
                    for key, _, _, force in evidence["spans"]))


def resolve(rows):
    """Rows from one exact key, ordered by source priority."""
    primary, first, _ = rows[0]
    conflicts, additions = [], []
    for field in FIELDS:
        values = [p[field] for _, p, _ in rows if p[field] is not None]
        if values and any(value != values[0] for value in values[1:]):
            conflicts.append(field)
        if values and first[field] is None:
            additions.append(field)
    choice, reason = primary, "retain"
    if conflicts:
        reason = "conflict"
    elif additions:
        # Require an exact named anchor, not just a common RAM quantity or a
        # family. No strengthening from an optional, conditional or opaque row.
        anchor = any(isinstance(first[k], list) and first[k] for k in ("cpu", "gpu"))
        if not _clean(rows[0]):
            reason = "primary_scope"
        elif not anchor:
            reason = "no_anchor"
        else:
            reason = "no_complete_superset"
            for row in rows[1:]:
                source, parsed, _ = row
                if _clean(row) and all(parsed[key] is not None for key in FIELDS if first[key] is not None or key in additions):
                    choice, reason = source, "superset"
                    break
    return choice, reason, conflicts, additions


def missing_ram_fill(rows):
    """When primary genuinely omitted RAM (not conditional or unparsed), adopt an unambiguous secondary RAM."""
    _, first, first_ev = rows[0]
    if first.get("ram_mib") is not None:
        return None, None
    if "ram" in (first.get("unresolved_fields") or []) or first.get("extra_hardware_conditions"):
        return None, None
    if any(key == "ram" for key, *_ in (first_ev.get("spans") or [])):
        return None, None
    secondary_rams = []
    for source, parsed, ev in rows[1:]:
        ram = parsed.get("ram_mib")
        if ram is not None and not parsed.get("extra_hardware_conditions") and not ev.get("versioned"):
            secondary_rams.append((source, ram))
    if not secondary_rams:
        return None, None
    values = {ram for _, ram in secondary_rams}
    if len(values) != 1:
        return None, None  # Conflicting secondary RAM values cannot be merged safely.
    return secondary_rams[0]


def reconcile(db, sources, report):
    order = {s["id"]: (PRIORITY[s["adapter"]], s["id"]) for s in sources if s["adapter"] in PRIORITY}
    records = db.execute("""
        SELECT a.appid, a.platform, a.tier, a.source_id, a.parsed, a.evidence
        FROM requirement_analysis a JOIN (
            SELECT appid,platform,tier FROM requirement_analysis
            GROUP BY appid,platform,tier HAVING count(*) > 1
        ) USING (appid,platform,tier)
        ORDER BY a.appid,a.platform,a.tier,a.source_id
    """)
    for key, candidates in groupby(records, lambda row: row[:3]):
        rows = sorted(((source, json.loads(p), json.loads(e)) for *_, source, p, e in candidates),
                      key=lambda row: order[row[0]])
        selected, reason, conflicts, additions = resolve(rows)
        primary = rows[0][0]
        filled_ram_source, filled_ram = (None, None)
        if selected == primary and reason != "superset":
            filled_ram_source, filled_ram = missing_ram_fill(rows)
            if filled_ram is not None:
                reason = f"ram_fill:{filled_ram_source}"
                additions = sorted(set(additions) | {"ram_mib"})
        db.execute("INSERT INTO requirement_resolution VALUES (?,?,?,?,?,?,?,?)",
                   (*key, primary, selected, reason, json.dumps(conflicts), json.dumps(additions)))
        if selected != primary:
            parsed = next(p for source, p, _ in rows if source == selected)
            db.execute("""UPDATE requirements SET source_id=?,cpu=?,gpu=?,ram_mib=?,
                gpu_vram_condition=?,extra_hardware_conditions=? WHERE appid=? AND platform=? AND tier=?""",
                       (*data_row(selected, parsed), *key))
            label = f"{key[1]}_{key[2]}"
            report[primary]["selected_records"][label] -= 1
            counts = report[selected]["selected_records"]
            counts[label] = counts.get(label, 0) + 1
        elif filled_ram is not None:
            db.execute("""UPDATE requirements SET ram_mib=? WHERE appid=? AND platform=? AND tier=?""",
                       (filled_ram, *key))
