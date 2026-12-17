"""Paired public checks of slash requirements. No publisher or sealed inputs."""
from collections import Counter
from io import BytesIO
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from steam_pipeline.normalize import parse_requirements
from .g2a import G0, G1B, git, historical, verify
from .g2a_review import node, write

PRIOR = "84c0fe627e9abda57d4cc96c8108bdf61574d2bf"
OUTPUT = Path("docs/reliability/g2a/slashes/results.json")
# Key, public text, probes expected to fail. A missing API report is unknown.
CASES = [
    ("count-isa", "CPU: 4 cores / AVX2 required", ["cores", "isa"]),
    ("threads-isa", "CPU: 4 cores / 8 threads, AVX2 required", ["cores", "threads", "isa"]),
    ("dedicated-api", "GPU: 4 GB dedicated VRAM / DirectX 11", ["memory", "api"]),
    ("reversed", "CPU: AVX2 / 8 threads / 4 cores", ["isa", "threads", "cores"]),
    ("compact", "CPU: 2.5 GHz/4 cores/8 threads/AVX2", ["cores", "threads", "isa"]),
    ("feature", "GPU: DX11 / 4 GB dedicated VRAM / feature level 11.0", ["memory", "level", "api"]),
    ("shared-count", "CPU: 4 cores / AVX2 / SSE2", ["cores"]),
    ("explicit", "CPU: 4 cores / AVX2 or 4 cores / SSE2", ["cores"]),
    ("isa-choice", "CPU: AVX2 / SSE2", []),
    ("adapter-choice", "GPU: GTX 970 (4 GB) / GTX 660 (2 GB)", []),
]


def prior(texts):
    archive = git("archive", "--format=zip", PRIOR, "steam_pipeline", "runtime/hardware-rules.json")
    with TemporaryDirectory() as directory, ZipFile(BytesIO(archive)) as source:
        source.extractall(directory)
        code = ("import json,sys; from steam_pipeline.normalize import parse_requirements; "
                "print(json.dumps([parse_requirements(t) for t in json.load(sys.stdin)]))")
        return json.loads(subprocess.check_output([sys.executable, "-X", "utf8", "-c", code],
                                                  cwd=directory, input=json.dumps(texts).encode()))


def cases():
    for name, text, shortfalls in CASES:
        field = text[:3].lower()
        higher = "8 cores" if field == "cpu" else "8 GB"
        for suffix, tail in [("base", ""), ("period", ". "+higher+" recommended."),
                             ("comma", ", "+higher+" preferred"), ("paren", " ("+higher+" optional)")]:
            probes = {key: "unknown" if key == "api" else "incompatible" for key in shortfalls}
            probes["pass"] = "compatible"
            if name in ("shared-count", "explicit", "isa-choice"):
                probes["isa"] = "compatible"
            if name == "adapter-choice":
                probes["memory"] = "compatible"
            yield name, text+tail, field, suffix, probes


def measure(rows, parsed):
    inputs, checks, drift, bases = [], [], [], {}
    for (name, _, field, suffix, probes), item in zip(rows, parsed, strict=True):
        if suffix == "base":
            bases[name] = item
        elif item != bases[name]:
            drift.append(name + "/" + suffix)
        for probe, expected in probes.items():
            inputs.append(dict(input=item, field=field, probe=probe))
            checks.append((f"{name}/{suffix}/{probe}", expected))
    outcomes = node("g2a-slash.mjs", inputs)
    counts, errors, decisions = Counter(), {}, {}
    for (key, expected), actual in zip(checks, outcomes, strict=True):
        decisions[key] = actual
        counts.update(checks=1, correct=int(actual == expected), hard=int(expected == "incompatible"),
                      missed=int(expected == "incompatible" and actual != expected),
                      falseCompatible=int(expected == "incompatible" and actual == "compatible"),
                      passing=int(expected == "compatible"), falseHard=int(expected == "compatible" and actual == "incompatible"),
                      unknown=int(expected == "unknown"), wrongUnknown=int(expected == "unknown" and actual != expected))
        if actual != expected:
            errors[key] = actual
    return dict(counts=counts, optionalDrift=drift, errors=errors), decisions


def main():
    verify()
    rows = list(cases())
    texts = [r[1] for r in rows]
    result = dict(g0=G0, g1b=G1B, prior=PRIOR, templates=len(CASES), texts=len(rows),
                  split="exposed development, repeated probes and optional variants")
    for method, parsed in [("legacy", historical(rows)), ("previous", prior(texts)),
                           ("corrected", [parse_requirements(t) for t in texts])]:
        outcome, decisions = measure(rows, parsed)
        outcome["audit"] = {k: decisions[k] for k in ("count-isa/period/isa", "threads-isa/base/isa",
                                                      "dedicated-api/base/memory")}
        result[method] = outcome
        print(method, outcome["counts"], outcome["audit"], "drift", len(outcome["optionalDrift"]))
    if result["corrected"]["errors"] or result["corrected"]["optionalDrift"]:
        raise ValueError(result["corrected"])
    if OUTPUT.exists():
        if json.loads(OUTPUT.read_bytes()) != result:
            raise ValueError("Evidence drift")
    else:
        OUTPUT.parent.mkdir(exist_ok=True)
        write(OUTPUT, result)


if __name__ == "__main__":
    main()
