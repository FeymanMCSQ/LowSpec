"""Custodian check of committed evidence. No network, model imports or predictions."""
from collections import Counter
from hashlib import sha256
import json
import math
from pathlib import Path
import re
import subprocess
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[2]
CANDIDATE = "eaec767d860eca5286ffd2441f5da0c8fe3b9010"
PUBLIC = "docs/reliability/g1b/"
PRIVATE = ROOT / ".dist/g1b-holdout"


def require(ok):
    if not ok:
        raise ValueError("Frozen evidence inconsistency")


def blob(path):
    return subprocess.check_output(["git", "show", CANDIDATE + ":" + path], cwd=ROOT)


def digest(obj):
    return sha256(json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def load(name):
    manifest = json.loads(blob(PUBLIC + name + "-commitment.json"))
    data = (PRIVATE / (name + ".json")).read_bytes()
    require(sha256(data).hexdigest() == manifest["sha256"])
    obj = json.loads(data)
    require(obj["version"] == manifest["version"])
    return obj, manifest


def packet():
    identification, im = load("identification")
    comparisons, cm = load("comparisons")
    cases, pairs = identification["cases"], comparisons["pairs"]
    require(len(cases) == len({r["id"] for r in cases}) == im["caseCount"])
    require(len({r["cluster"] for r in cases}) == im["clusters"])
    for key, counts in [("group", "groups"), ("action", "actions"), ("class", "sources")]:
        sub = {"action": "expected", "class": "evidence"}.get(key)
        require(Counter((r[sub] if sub else r)[key] for r in cases) == im[counts])

    urls, reports = set(), []
    for n, row in enumerate(cases, 1):
        e, inp = row["evidence"], row["input"]
        seen = e["selection"]["observed"]
        checks = e["independentCheck"]
        require(e["reason"] and checks and e["accessed"] == im["date"])
        require(digest(e["selection"]) == e["selectionSha256"] and digest(checks) == e["checkSha256"])
        require(inp["ramGiB"] is None and set(row["paths"]) == {"manual", "api"} and len(row["paths"]) == 2)
        require(inp["adapters"] == seen["adapters"] and len(set(inp["adapters"])) == len(inp["adapters"]) > 0)
        require(inp["cpu"] == (None if e["hostWithheld"] else seen["cpu"]))
        require(all(check["url"] != e["url"] and check["facts"] for check in checks))
        urls.update([e["url"], *(check["url"] for check in checks)])
        reports.append(dict(ordinal=n, sourceClass=e["class"], domain=urlsplit(e["url"]).hostname,
                            sourceYear=e["sourceDate"][:4] if e["sourceDate"] else None,
                            corroborationDomains=[urlsplit(x["url"]).hostname for x in checks],
                            evidenceSha256=digest(e)))
    require(len({r["evidence"]["url"] for r in cases}) == len(cases))
    require(len({r["evidence"]["selectionSha256"] for r in cases}) == len(cases))
    identification_urls = urls.copy()

    eligible = [p for p in pairs if p["applicable"]]
    require(len(pairs) == len({p["id"] for p in pairs}) == cm["counts"]["total"])
    require(len(eligible) == cm["counts"]["primary"] and len(cases) + len(eligible) == 33)
    require(set(comparisons["sources"]) == {p["sourceRef"] for p in pairs} == set("ABCDEF"))
    series, unique, displays = [], set(), 0
    for ref, source in comparisons["sources"].items():
        rows = [p for p in pairs if p["sourceRef"] == ref]
        facts = [{k: v for k, v in p.items() if k != "id"} for p in rows]
        require(digest(facts) == source["selectedSha256"] and source["rig"])
        urls.add(source["url"])
        if "setupUrl" in source:
            urls.add(source["setupUrl"])
        urls.update(source.get("hostVerification", []))
        for p in rows:
            require(p["applicable"] is (ref in "ABDE") and bool(p["reason"]) != p["applicable"])
            require(p["settings"] and p["metric"] and p["workload"] and p["cluster"])
            require((p["kind"], p["unit"], p["higherIsBetter"]) == {
                "transcoding": ("cpu", "seconds", False), "rendering": ("cpu", "points", True),
                "gaming": ("gpu", "FPS", True)}[p["workloadType"]])
            a, b = p["left"], p["right"]
            require(a["model"] != b["model"])
            unique.add((ref, p["workload"], p["settings"], frozenset((a["model"], b["model"]))))
            for part in (a, b):
                require(part["setup"] and part["hostCpu"] and part["memoryChannels"] is None)
                require(math.isfinite(part["value"]) and part["value"] > 0)
                if ref in "AB":
                    require(part["hostCpu"] == part["model"])
                    text = part["display"]
                    if p["unit"] == "seconds":
                        minutes, seconds = map(int, text.split(":"))
                        require(0 <= seconds < 60 and part["value"] == minutes * 60 + seconds)
                    else:
                        require(int(text.replace(".", "")) == part["value"])
                    displays += 1
            if ref in "AB":
                ram = a["setup"].partition(",")[2].strip()
                require("DDR" in ram and ram == b["setup"].partition(",")[2].strip())
            if ref in "DE":
                require(a["hostCpu"] == b["hostCpu"])
        for workload in sorted({p["workloadType"] for p in rows}):
            group = [p for p in rows if p["workloadType"] == workload]
            detail = dict(source=ref, domain=urlsplit(source["url"]).hostname, date=source["date"],
                          seriesSha256=source["selectedSha256"], workload=workload,
                          ordinals=[n for n, p in enumerate(pairs, 1) if p in group],
                          clusters=len({p["cluster"] for p in group}), eligible=sum(p["applicable"] for p in group))
            if ref in "AB":
                detail["differentPowerOrdinals"] = [n for n in detail["ordinals"] if
                    pairs[n-1]["left"]["setup"].split(",")[0] != pairs[n-1]["right"]["setup"].split(",")[0]]
            series.append(detail)
    require(len(unique) == len(pairs))
    require(len({frozenset((p["left"]["model"], p["right"]["model"])) for p in eligible}) == len(eligible))
    require(len({p["cluster"] for p in eligible}) == 13)
    for workload in cm["workloads"]:
        group = [p for p in pairs if p["workloadType"] == workload["workloadType"]]
        require(len(group) == workload["pairs"] and sum(p["applicable"] for p in group) == workload["applicable"])
        require(len({p["cluster"] for p in group}) == workload["charts"])
        require(len({p["sourceRef"] for p in group}) == workload["series"])
    # Compare source references and hardware names only. No serving comparisons.
    inputs = ["sources.lock.json", "runtime/device-identities.json", "scripts/reliability/cases.json",
              "validation/gpu-performance-holdout.json", "validation/low-end.json",
              "validation/recommendation-cases.json", "prototype/performance/host-evidence.json",
              "prototype/performance/specifications.json", "prototype/performance/cpu-anchors.tsv",
              "prototype/performance/cpu.tsv", "prototype/performance/gpu.tsv"]
    corpus = b"\n".join(map(blob, inputs))
    require(all(urlsplit(url).scheme == "https" and urlsplit(url).hostname for url in urls))
    reused = {url for url in urls if url.encode() in corpus}
    excluded_checks = set(comparisons["sources"]["F"]["hostVerification"])
    require(len(reused) == 1 and reused <= excluded_checks and not reused & identification_urls)
    require(not any(s[k] in reused for s in comparisons["sources"].values() for k in ("url", "setupUrl") if k in s))
    anchors = blob("prototype/performance/cpu-anchors.tsv").decode().splitlines()
    training = {r.split("|")[0].strip() for r in anchors if r.strip().endswith("|train")}
    cpus = {p[k]["model"] for p in eligible for k in ("left", "right") if p["kind"] == "cpu"}
    charts = json.loads(blob("validation/gpu-performance-holdout.json"))["cohorts"]
    gpus = {p[k]["model"] for p in eligible for k in ("left", "right") if p["kind"] == "gpu"}
    overlap = dict(scanned=inputs, distinctUrls=len(urls), literalUrlsInInputs=len(reused),
                   reusedOnlyIn="F host verification", identificationUrls=len(identification_urls),
                   reusedDomains=sorted(urlsplit(u).hostname for u in reused),
                   distinctCpuEndpoints=len(cpus), distinctGpuEndpoints=len(gpus),
                   trainingCpuNames=len({re.sub(r"^(intel|amd) ", "", k) for k in cpus} & training),
                   priorChartGpuNames=len(gpus & {k for chart in charts for k in chart["fps"]}))
    return dict(candidate=CANDIDATE, baseline="82212ac35c043ae6c6197eba167a00bb3294a62f",
                sha256={"identification": im["sha256"], "comparisons": cm["sha256"]},
                identification=reports, performance=series, overlap=overlap, verifiedCpuDisplayCells=displays,
                applicablePaths=dict(manual=sum(len(r["input"]["adapters"]) == 1 for r in cases),
                                     api=sum(bool(r["input"]["cpu"]) for r in cases)),
                eligible=len(cases)+len(eligible), excluded=len(pairs)-len(eligible))


if __name__ == "__main__":
    try:
        require(packet() == json.loads((ROOT / PUBLIC / "eligibility.json").read_bytes()))
    except Exception:
        raise SystemExit("Verification failed. Check custody, Git history and frozen evidence privately.") from None
    print("Provenance packet matches the committed inputs. No predictions requested.")
