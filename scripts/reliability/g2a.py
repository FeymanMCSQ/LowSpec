"""Public, exposed parser controls. No sealed inputs, publisher text or downloads."""

import argparse
from collections import Counter
import hashlib
from io import BytesIO
import json
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from steam_pipeline.normalize import parse_primary, parse_requirements
from .frozen import G0, MODULES
from .hardware import ROOT, text_sha

G1B = "eaec767d860eca5286ffd2441f5da0c8fe3b9010"
OUT = ROOT / "docs/reliability/g2a"
CASES = Path(__file__).with_name("g2a-controls.json")
NODE = Path(__file__).with_name("g2a-constraints.mjs")


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT)


def verify():
    if git("diff", "--name-only", G0, G1B, "--", "steam_pipeline", "runtime/hardware-rules.json"):
        raise ValueError("Expected the same parser at both approved revisions")
    if git("diff", "--name-only", G1B, "--", *MODULES):
        raise ValueError("The G1b assessor or its inputs changed")


def historical(cases):
    files = ["steam_pipeline/" + f for f in ("__init__.py", "normalize.py", "constraints.py")]
    files.append("runtime/hardware-rules.json")
    archive = git("archive", "--format=zip", G0, *files)
    with TemporaryDirectory() as directory, ZipFile(BytesIO(archive)) as source:
        source.extractall(directory, files)
        replay = ("import json,sys; from steam_pipeline.normalize import parse_requirements; "
                  "print(json.dumps([parse_requirements(t) for t in json.load(sys.stdin)]))")
        return json.loads(subprocess.check_output([sys.executable, "-X", "utf8", "-c", replay],
                          cwd=directory, input=json.dumps([c[1] for c in cases]).encode()))


def simple(text):
    result = {"cpu": None, "gpu": None, "ram_mib": None}
    match = re.search(r"\b(?:memory|ram):\s*(\d+)\s*(gb|mb)\b", text, re.I)
    if match:
        result["ram_mib"] = int(match[1]) * (1024 if match[2].lower() == "gb" else 1)
    return result


def tuples(parsed):
    values = set()

    def emit(prefix, item):
        for name, value in item.items():
            if name in {"unparsed", "unparsed_alternative", "unparsed_feature_level", "options"}:
                continue
            for part in value if isinstance(value, list) else [value]:
                values.add(f"{prefix}.{name}={str(part).lower()}")

    if parsed["ram_mib"]:
        values.add("ram_mib=" + str(parsed["ram_mib"]))
    for key in ("cpu", "gpu"):
        spec = parsed[key]
        if not spec:
            continue
        if isinstance(spec, list):
            branches = [{"model": model} for model in spec]
        else:
            emit(key, spec)
            branches = spec["options"]
        for i, branch in enumerate(branches):
            item = dict(branch)
            if key == "gpu" and isinstance(spec, dict) and item.get("vram_mib") == spec.get("vram_mib"):
                item.pop("vram_mib", None)
            emit(f"{key}.{i}", item)
    return values


def score():
    verify()
    cases = json.loads(CASES.read_bytes())
    if historical(cases) != [parse_primary(c[1]) for c in cases]:
        raise ValueError("Legacy parser no longer reproduces the frozen controls")
    methods = {"simpleRam": simple, "g0AndG1b": parse_primary, "candidate": parse_requirements}
    inputs = [{"input": parse(case[1]), "path": case[3] if len(case) == 4 else None}
              for parse in methods.values() for case in cases]
    outcomes = json.loads(subprocess.check_output(["node", "--experimental-sqlite", str(NODE)],
                                                  input=json.dumps(inputs).encode()))
    result = {"split": "exposed synthetic development", "g0": G0, "g1b": G1B,
              "cases": len(cases), "hashesLF": {str(f.relative_to(ROOT).as_posix()): text_sha(f)
              for f in [CASES, NODE, Path(__file__), *sorted((ROOT / "steam_pipeline").glob("*.py"))]},
              "methods": {}, "decisions": {}}
    remaining = iter(zip(inputs, outcomes, strict=True))
    for name in methods:
        counts = Counter(dict(correct=0, labelled=0, extracted=0, exact=0, mandatory=0, exactMandatory=0,
                              confirmedFailures=0, missedFailures=0, nonmandatory=0, falseFailures=0))
        for case in cases:
            key, _, label = case[:3]
            data, hard = next(remaining)
            expected, actual = set(label), tuples(data["input"])
            counts.update(correct=len(expected & actual), labelled=len(expected), extracted=len(actual),
                          exact=int(expected == actual), mandatory=int(bool(expected)),
                          exactMandatory=int(bool(expected) and expected == actual))
            if hard is not None:
                if data["path"].endswith("fail"):
                    counts.update(confirmedFailures=1, missedFailures=int(not hard))
                else:
                    counts.update(nonmandatory=1, falseFailures=int(hard))
            result["decisions"].setdefault(key, {})[name] = {
                "missing": sorted(expected - actual), "spurious": sorted(actual - expected), "hardFailure": hard}
        result["methods"][name] = counts
    return result


def record(name, result, mode):
    path = OUT / (name + ".json")
    if mode.write:
        OUT.mkdir(exist_ok=True)
        path.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n", encoding="utf-8", newline="\n")
    if mode.check and json.loads(path.read_bytes()) != result:
        raise ValueError(f"Evidence drift: {name}")
    print(name, hashlib.sha256(json.dumps(result, sort_keys=True).encode()).hexdigest())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = score()
    print(json.dumps(result["methods"], indent=2))
    record("controls", result, args)


if __name__ == "__main__":
    main()
