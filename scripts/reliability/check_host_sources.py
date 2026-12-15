"""Verify G1a host evidence offline with pypdf and the private .dist/g1a-source inputs.

Run python -m scripts.reliability.check_host_sources from the repository root.
The three Intel selections contain the rendered values specified in hashScope.
"""

import hashlib
import html
import io
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[2]
REFERENCE = ROOT / "prototype/performance"
INPUTS = ROOT / ".dist/g1a-source"
FILES = {
    "amd-9600x": "amd-9600x.html",
    "amd-uma": "amd-uma.html",
    "granite-ridge": "amd-igpu-wiki.html",
    "rdna2": "amd-rdna2-wiki.html",
    "intel-n-series": "intel-n-series.pdf",
    "intel-chart": "intel-core-comparison.pdf",
    "intel-whl": "intel-whl.pdf",
    "intel-platforms": "intel-metrics-readme.md",
    "intel-n100": "intel-n100-selection.txt",
    "intel-8265u": "intel-8265u-selection.txt",
    "intel-memory": "intel-memory-selection.txt",
}


def check(condition, message):
    if not condition:
        raise ValueError(message)


def verify_sources(sources, directory):
    rows = [row for row in (REFERENCE / "gpu.tsv").read_bytes().splitlines()
            if row.startswith(b"uhd graphics 620|")]
    check(len(rows) == 1, "Expected one UHD Graphics 620 row in gpu.tsv")
    raw = {"uhd-620-family": rows[0]}
    for key, filename in FILES.items():
        path = directory / filename
        check(path.is_file(), f"Missing private input {path}")
        raw[key] = path.read_bytes()
    check(raw.keys() == sources.keys(), "Source IDs differ from the 12 pinned G1a sources")
    for key, data in raw.items():
        check(hashlib.sha256(data).hexdigest() == sources[key]["sha256"], f"{key} SHA-256 mismatch")
    return raw


def verify_amd(host, raw):
    def page(key):
        text = re.sub(r"<[^>]+>", " ", raw[key].decode())
        return " ".join(html.unescape(text).split())

    amd = page("amd-9600x")
    check("Zen 5" in amd and "Granite Ridge" in amd and host["cpuFamily"] == "zen5", "9600X CPU family")
    check(f"Graphics Core Count {host['computeUnits']} Graphics Frequency {host['graphicsMHz']} MHz" in amd
          and host["baseMHz"] is None and host["maxMHz"] is None, "9600X graphics units or clock semantics")
    granite = page("granite-ridge").rpartition("Granite Ridge (9000 series, Zen 5/RDNA2 based, 2024)")[2][:3000]
    check("9600X" in granite and f"integrated RDNA 2 GPU with {host['computeUnits']} CUs" in granite
          and host["architecture"] == "rdna2", "9600X integrated architecture")
    shaders = re.search(r"Each Compute Unit contains (\d+) shader cores", page("rdna2"))
    check(shaders and host["lanes"] == host["computeUnits"] * int(shaders[1])
          and host["gpu"] == f"amd radeon graphics {host['lanes']}sp"
          and host["association"] == "inferred", "9600X host-specific shader inference")
    limits = host["memoryMaxMTpsByDimms"]
    check("shared with the integrated graphics controller" in page("amd-uma")
          and f"Memory Channels {host['maxChannels']}" in amd, "9600X shared memory or channels")
    check(set(limits) == {"2", "4"} and host["memoryMaxMTps"] == {"DDR5": max(limits.values())}
          and all(f"{count}x{rank}R DDR5-{speed}" in amd for count, speed in limits.items()
                  for rank in (1, 2)), "9600X DIMM and rank speed limits")


def verify_intel(n100, core, raw):
    from pypdf import PdfReader

    def page(key, number):
        text = PdfReader(io.BytesIO(raw[key])).pages[number - 1].extract_text()
        return " ".join(text.split())

    check(raw["intel-n100"].decode().splitlines() == [
        "N100", "Products formerly Alder Lake-N", str(n100["maxChannels"]),
        f"{n100['maxMHz']} MHz", str(n100["executionUnits"]), "0x46D1"
    ] and n100["baseMHz"] is None, "N100 ARK channels, graphics clock or execution units")
    check(b"| Xe-LP | Alder Lake-N |" in raw["intel-platforms"] and n100["architecture"] == "xe-lp"
          and n100["cpuFamily"] == "alder-lake-n", "N100 platform architecture")
    units = n100["executionUnits"]
    check(f"N100 4C 4T 6 MB Up to 3.4 GHz {units} EU Up to {n100['maxMHz']}MHz" in page("intel-n-series", 7)
          and n100["gpu"] == f"intel uhd graphics {units}eu" and n100["association"] == "documented",
          "N100 graphics association in Intel N-series presentation")
    row = page("intel-chart", 2).partition("N100 Intel")[2][:260]
    check(f"UHD Graphics {n100['maxMHz']} MHz" in row
          and n100["memoryMaxMTps"] == {k: int(v) for k, v in re.findall(r"((?:LP)?DDR\d) (\d+) MT/s", row)},
          "N100 memory or graphics in Intel comparison chart")
    boost = f"{core['maxMHz'] / 1000:.2f} GHz"
    check(raw["intel-8265u"].decode().splitlines() == [
        "i5-8265U", "Products formerly Whiskey Lake", str(core["maxChannels"]),
        f"{core['baseMHz']} MHz", boost, "3EA0, 3EA1"
    ] and core["cpuFamily"] == "whiskey-lake", "i5-8265U ARK family, channels or graphics clocks")
    row = page("intel-chart", 6).partition("i5-8265U Intel")[2][:210].replace("- ", "-")
    check("15 W" in row and f"UHD Graphics {boost}" in row
          and core["memoryMaxMTps"] == {k: int(v) for k, v in re.findall(r"((?:LP)?DDR\d)-(\d+)", row)},
          "i5-8265U memory, graphics or power in Intel comparison chart")
    table = page("intel-whl", 11)
    for stepping in ("W0", "V0"):
        pattern = rf"Mobile U42 15 {core['executionUnits']} Core i5 620 Intel. UHD Graphics WHL {stepping}.{{0,40}}3EA0"
        check(re.search(pattern, table), f"Whiskey Lake {stepping} Core i5 device or execution units")
    check(core["gpu"] == "intel uhd graphics 620" and core["association"] == "inferred"
          and raw["uhd-620-family"].decode().split("|")[1] == core["architecture"], "UHD 620 association")
    check(all(term in raw["intel-memory"] for term in (b"128 MB", b"fictitious", b"system memory",
                                                       b"not an ongoing reservation")), "Intel UMA reporting")


def main():
    evidence = json.loads((REFERENCE / "host-evidence.json").read_bytes())
    hosts = evidence["hosts"]
    check(set(hosts) == {"amd ryzen 5 9600x", "intel n100", "intel core i5-8265u"}, "Unexpected G1a host set")
    raw = verify_sources(evidence["sources"], INPUTS)
    cited = set()
    for cpu, host in hosts.items():
        check(host["memory"] == "shared" and "vramMiB" not in host, f"{cpu} shared graphics memory")
        check(host["fieldSources"].keys() == host.keys() - {"fieldSources", "notes"}, f"{cpu} field coverage")
        for field, ids in host["fieldSources"].items():
            check(ids and set(ids) <= raw.keys(), f"{cpu} missing or unknown citation for {field}")
            cited.update(ids)
    check(cited == raw.keys(), "Unreferenced G1a host sources")
    verify_amd(hosts["amd ryzen 5 9600x"], raw)
    verify_intel(hosts["intel n100"], hosts["intel core i5-8265u"], raw)
    print(f"Verified {len(raw)} source hashes and host specifications for 9600X, N100 and i5-8265U.")


if __name__ == "__main__":
    try:
        main()
    except (ImportError, KeyError, OSError, TypeError, ValueError) as error:
        raise SystemExit(f"G1a host verification failed: {error}") from error
