"""Verify Intel CPU evidence in place with pypdf. No PDF text is published."""

import hashlib
import io
import json
import re
from decimal import Decimal
from pathlib import Path

from pypdf import PdfReader

from prototype.performance.recovery import (
    INTEL_BOOST, INTEL_CHART, INTEL_SHA, INTEL_SPLITS, INTEL_THREADS, NO_TURBO,
)

ROOT = Path(__file__).resolve().parents[2]
# The chart separates P, E and low-power E counts. Only the column after
# threads says whether Max Turbo Frequency is applicable.
ROW = re.compile(
    r"(\S+(?: plus)?) intel® core™ (ultra )?(?:series \d|\d+th|n/a) (\w+) 20\d\d "
    r"(\d+) (\d+|n/a) (\d+|n/a) (\d+|n/a) (\d+) (n/a|[\d.]+ ghz)"
)


def verify(pdf, specs):
    if hashlib.sha256(pdf).hexdigest() != INTEL_SHA:
        raise ValueError("Intel comparison chart SHA-256 mismatch")
    targets = NO_TURBO.keys() | INTEL_SPLITS.keys() | INTEL_BOOST.keys() | INTEL_THREADS.keys()
    attributed = {key for key, part in specs.items()
                  if any(source.startswith(INTEL_CHART) for source in part["sources"])}
    if attributed != targets:
        raise ValueError(f"Incorrect chart attribution: {sorted(attributed ^ targets)}")
    seen = set()
    for page, sheet in enumerate(PdfReader(io.BytesIO(pdf)).pages, 1):
        text = " ".join(sheet.extract_text().lower().split())
        for sku, ultra, tier, cores, p, e, lp, threads, turbo in ROW.findall(text):
            # Page 3 has superscript footnotes attached to these two SKUs.
            sku = {"i5-13500h7": "i5-13500h", "i3-1315u6": "i3-1315u"}.get(sku, sku)
            key = "intel core " + (sku if sku.startswith("i") else f"{ultra}{tier} {sku}")
            if key not in targets:
                continue
            part = specs[key]
            links = [s for s in part["sources"] if s.startswith(INTEL_CHART)]
            if key in seen or links != [f"{INTEL_CHART}#page={page}"]:
                raise ValueError(f"{key} has duplicate rows or incorrect page provenance")
            seen.add(key)
            fields = {"cores": int(cores), "threads": int(threads)}
            if key in NO_TURBO:
                if NO_TURBO[key] != page or turbo != "n/a" or "maxMHz" in part:
                    raise ValueError(f"{key} has conflicting turbo evidence")
                fields["boostStatus"] = "inapplicable"
            if key in INTEL_SPLITS:
                split = page, int(p), int(e), int(threads)
                if lp != "n/a" or int(p) + int(e) != int(cores) or INTEL_SPLITS[key] != split:
                    raise ValueError(f"{key} core split disagrees with the chart")
                fields.update(performanceCores=int(p), efficiencyCores=int(e))
            if key in INTEL_THREADS and INTEL_THREADS[key] != int(threads):
                raise ValueError(f"{key} thread count disagrees with the chart")
            if key in INTEL_BOOST or "maxMHz" in part:
                mhz = Decimal(turbo.removesuffix(" ghz")) * 1000
                if key in INTEL_BOOST and mhz != INTEL_BOOST[key]:
                    raise ValueError(f"{key} maximum turbo frequency disagrees with the chart")
                fields["maxMHz"] = int(mhz)
            for field, value in fields.items():
                if part.get(field) != value:
                    raise ValueError(f"{key} published {field} disagrees with the chart")
    if targets != seen:
        raise ValueError(f"Unverified Intel models: {sorted(targets - seen)}")
    return {"sha256": INTEL_SHA, "verified": len(seen), "turboInapplicable": len(NO_TURBO),
            "coreSplits": len(INTEL_SPLITS), "chartBoosts": len(INTEL_BOOST),
            "maxMHzChecked": sum("maxMHz" in specs[key] for key in seen),
            "threadsOnly": len(INTEL_THREADS)}


if __name__ == "__main__":
    chart = (ROOT / ".dist/g1a-source/intel-core-comparison.pdf").read_bytes()
    processors = json.loads((ROOT / "prototype/performance/specifications.json").read_bytes())["cpu"]
    print(json.dumps(verify(chart, processors), indent=2))
