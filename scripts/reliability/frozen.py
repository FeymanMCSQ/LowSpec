"""Use the original comparison and query code when replaying an earlier gate."""
from io import BytesIO
import subprocess
from zipfile import ZipFile

from .hardware import FILES, ROOT

G0 = "f30bf5a287d317ce7847d9bc51caa00fd84cf63d"
G1A = "82212ac35c043ae6c6197eba167a00bb3294a62f"
MODULES = ["prototype/hardware.mjs", "prototype/performance/assessment.mjs",
           "prototype/performance/model.mjs", "runtime/compatibility.mjs", "runtime/hardware.mjs",
           "runtime/hardware-rules.json", "web/catalogue.mjs", "web/full-discovery.mjs", *FILES]


def original(commit, target):
    archive = subprocess.check_output(["git", "archive", "--format=zip", commit, *MODULES], cwd=ROOT)
    with ZipFile(BytesIO(archive)) as source:
        for name in MODULES:
            path = target / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(source.read(name))
