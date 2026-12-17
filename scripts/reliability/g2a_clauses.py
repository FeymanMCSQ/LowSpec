"""Exposed G2a regression matrix. No publisher data or sealed inputs."""
from collections import Counter
from io import BytesIO
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from steam_pipeline.normalize import parse_requirements
from .g2a import G0, G1B, git, historical, tuples, verify
from .g2a_review import controls, node

PRIOR = "684c51a8a6f7e9700467a0a049e4e5650adcd27c"
CPU = ["cpu.0.cores=4", "cpu.0.instruction_sets=avx2"]
GPU = ["gpu.0.model=nvidia gtx 660", "gpu.0.vram_mib=4096", "gpu.0.dedicated_memory=true"]
RAM = ["ram_mib=1536"]
ISA = ["cpu.0.instruction_sets=sse4.2", "cpu.0.instruction_sets=avx2"]
SHARED = ["gpu.0.opengl=3.3", "gpu.0.vram_mib=1536", "gpu.0.shared_memory_allowed=true"]


def cases():
    for name, mark in [("sentence", ". "), ("compact", "."), ("comma", ", "), ("semicolon", "; "),
                       ("line", "\r\n"), ("dash", " — "), ("bullet", " • "), ("bang", "! "),
                       ("paren", " ("), ("colon", ": ")]:
        for field, left, right, expected, probe in [
            ("cpu", "CPU: 4 cores and AVX2 required", "8 cores recommended", CPU, "isa"),
            ("gpu", "GPU: GTX 660 and 4 GB dedicated VRAM", "8 GB recommended", GPU, "capacity"),
            ("ram", "Memory: 1,5 GB minimum", "6 GB preferred", RAM, "pass"),
            ("isa", "Instruction set: SSE4.2 and AVX2 required", "AVX optional", ISA, "isa"),
        ]:
            yield name+"-"+field, left+mark+right+(")." if name=="paren" else "."), expected, probe
    yield "prefix", "CPU: Required: 4 cores and AVX2. Recommended: 8 cores.", CPU, "isa"
    yield "inverted", "CPU: 8 cores are recommended. 4 cores and AVX2 are required.", CPU, "isa"
    yield "middle", "CPU: 4 cores. 8 cores preferred. AVX2 mandatory.", CPU, "isa"
    yield "compound", "CPU: 4 cores and AVX2 required. 8 cores and AVX recommended.", CPU, "isa"
    yield "suggested", "GPU: GTX 660 and 4 GB dedicated VRAM required; 8 GB suggested.", GPU, "capacity"
    yield "negated", "Memory: 1.5 GB required. 8 GB is not required.", RAM, "pass"
    yield "and", "CPU: 4 cores and AVX2 mandatory and 6 cores preferred", CPU, "isa"
    yield "bare", "CPU: 4 cores and AVX2 (optional).", ["cpu.0.cores=4"], "pass"
    yield "after", "CPU: 4 cores and AVX2 required (8 cores recommended).", CPU, "isa"
    yield "multiple", "CPU: 4 cores, AVX optional. AVX2 required. 6 cores suggested.", CPU, "isa"
    yield "clock", "CPU: 2.75 GHz and AVX2 required. 3.0 GHz recommended.", [
        "cpu.0.clock_mhz=2750", "cpu.0.instruction_sets=avx2"], "isa"
    yield "notes", "Notes: CPU requires AVX2. AVX optional.", ["cpu.0.instruction_sets=avx2"], "isa"
    yield "suffix-notes", "Notes: AVX2 required. SSE4.2 optional.", ["cpu.0.instruction_sets=avx2"], "isa"
    yield "adjacent", "GPU: GTX 660. 4 GB dedicated VRAM. 6 GB recommended.", GPU, "capacity"
    for index, arch in enumerate(["x86/x64", "X64 / X86", "x86 / x86-64"]):
        yield f"arch-{index}", f"CPU: {arch} processor with 4 cores and AVX2 support", CPU, "isa"
    yield "separate", "CPU: 4 cores / AVX2 required", CPU, "isa"
    for index, value in enumerate(["1.5 GB shared memory and OpenGL 3.3", "OpenGL 3.3 with 1,5 GB shared VRAM",
                                   "1536 MB of shared memory, OpenGL 3.3", "OpenGL 3.3 / 1.5 GB shared memory",
                                   "1.5 GB shared graphics memory (OpenGL 3.3)"]):
        yield f"shared-{index}", "GPU: "+value, SHARED, "pass"


def prior(texts):
    archive = git("archive", "--format=zip", PRIOR, "steam_pipeline", "runtime/hardware-rules.json")
    with TemporaryDirectory() as root, ZipFile(BytesIO(archive)) as source:
        source.extractall(root)
        code = ("import json,sys; from steam_pipeline.normalize import parse_requirements; "
                "print(json.dumps([parse_requirements(t) for t in json.load(sys.stdin)]))")
        return json.loads(subprocess.check_output([sys.executable, "-X", "utf8", "-c", code],
                                                  cwd=root, input=json.dumps(texts).encode()))


def results(data, parsed):
    inputs = [dict(input=p, field=expected[0][:3], probe=probe)
              for p, (_, _, expected, probe) in zip(parsed, data, strict=True)]
    outcomes = node("g2a-mixed.mjs", inputs)
    counts, errors = Counter(), {}
    for (name, _, expected, probe), p, out in zip(data, parsed, outcomes, strict=True):
        actual = tuples(p)
        target = "compatible" if probe == "pass" else "incompatible"
        counts.update(cases=1, exact=int(actual == set(expected)), correct=len(actual.intersection(expected)),
                      expected=len(expected), extracted=len(actual), hard=int(probe != "pass"),
                      missed=int(probe != "pass" and out["status"] != target),
                      falseCompatible=int(probe != "pass" and out["status"] == "compatible"),
                      safe=int(probe == "pass"), falseHard=int(probe == "pass" and out["status"] == "incompatible"),
                      correctStatus=int(out["status"] == target))
        if actual != set(expected) or out["status"] != target:
            errors[name] = dict(missing=sorted(set(expected)-actual), extra=sorted(actual-set(expected)), **out)
    return dict(counts=counts, errors=errors)


def main():
    verify()
    data = list(cases())
    texts = [row[1] for row in data]
    report = dict(g0=G0, g1b=G1B, prior=PRIOR, split="exposed, correlated punctuation and wording controls")
    for name, parsed in [("legacy", historical(data)), ("priorParser", prior(texts)),
                         ("corrected", [parse_requirements(t) for t in texts])]:
        report[name] = results(data, parsed)
        print(name, report[name]["counts"])
    if report["corrected"]["errors"]:
        raise ValueError(report["corrected"]["errors"])
    previous = controls()
    report["previousControls"] = previous["mixed"]["corrected"]["counts"]
    report["originalControls"] = previous["original"]["candidate"]
    path = Path("docs/reliability/g2a/clauses/results.json")
    if path.exists():
        if json.loads(path.read_bytes()) != report:
            raise ValueError("Regression report changed")
    else:
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("x", encoding="utf8", newline="\n") as out:
            json.dump(report, out, indent=2, sort_keys=True)
            out.write("\n")


if __name__ == "__main__":
    main()
