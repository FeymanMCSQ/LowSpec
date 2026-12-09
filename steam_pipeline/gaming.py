"""Import first-party gaming observations with their settings and provenance."""

import json
import math
import re

from .normalize import model

# AppIDs from the upstream game registry and the publisher's Steam listing.
SCENARIOS = {
    "cyberpunk_2077_benchmark": (1091500, "built_in_benchmark"),
    "black_myth_wukong_benchmark_tool": (3132990, "standalone_benchmark"),
    "helldivers_2": (553850, "gameplay"),
}
# Exact board labels from the source. The custom Steam Machine GPU has no
# interchangeable retail model.
GPU_MODELS = {
    "rtx_2080_ti_11gb_zotac_gaming_blower": "nvidia rtx 2080 ti",
    "rtx_5080_16gb_fe": "nvidia rtx 5080",
}


def ingest_gaming(db, sources, paths):
    counts = {"input_records": 0, "measured_records": 0, "excluded_records": 0}
    devices, scenarios = set(), set()
    for source in sources:
        data = json.loads(paths[source["id"]].read_text())
        commit = source["source_commit"]
        metadata = data["metadata"]
        if (data["_license"]["name"] != "CC-BY-4.0"
                or not re.fullmatch(r"[0-9a-f]{40}", commit)
                or not re.fullmatch(r"[0-9a-f]{12,40}", metadata["commit"])
                or not commit.startswith(metadata["commit"])
                or metadata["synthetic_data"] is not False
                or data["count"] != len(data["records"])):
            raise ValueError("Open GPU Benchmarks source metadata has changed")
        for run in data["records"]:
            counts["input_records"] += 1
            game = SCENARIOS.get(run["game_id"])
            if (not game or run["source"] != "official" or run["game_type"] != "game"
                    or run["synthetic"] is not False
                    or run["proof_level"] not in {"raw-log", "maintainer-verified"}):
                counts["excluded_records"] += 1
                continue
            value = run["avg_fps"]
            memory = run["memory_gb"]
            if (not isinstance(value, (int, float)) or not math.isfinite(value) or value <= 0
                    or not isinstance(memory, int) or not 0 < memory <= 1024
                    or not run["game_version"]
                    or not re.fullmatch(r"data/official/[a-z0-9_/]+\.yaml", run["source_file"])):
                raise ValueError(f"Incomplete measured gaming record: {run['id']}")
            appid, scenario = game
            proof = f"https://github.com/MattyStacks/open-gpu-benchmarks/blob/{commit}/{run['source_file']}"
            settings = {name: run[name] for name in (
                "game_id", "game_version", "date", "resolution", "graphics_preset", "graphics_api",
                "upscaling", "frame_generation", "driver", "testbench_id", "testbench_source_id",
                "memory_type", "memory_channels", "os_detail", "os_build", "proton",
                "capture_method", "proof_level", "proof_reference", "overclocked",
            )}
            db.execute(
                "INSERT INTO gaming_observations VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (run["id"], source["id"], appid, scenario, run["cpu"], run["gpu_name"],
                 model(run["cpu"], "cpu"), GPU_MODELS.get(run["gpu_id"]), memory * 1024,
                 run["os"], value, json.dumps(settings, sort_keys=True), proof),
            )
            counts["measured_records"] += 1
            devices.add(run["gpu_id"])
            scenarios.add(run["game_id"])
    gpu_comparison_games = db.execute("""
        SELECT COUNT(DISTINCT appid) FROM (
            SELECT appid FROM gaming_observations WHERE gpu_model IS NOT NULL
            GROUP BY appid, scenario, platform, cpu_model, ram_mib,
                     json_extract(settings,'$.testbench_id','$.game_version','$.resolution',
                         '$.graphics_preset','$.graphics_api','$.upscaling','$.frame_generation',
                         '$.memory_type','$.memory_channels','$.os_build','$.proton','$.overclocked')
            HAVING COUNT(DISTINCT gpu_model) >= 2
        )
    """).fetchone()[0]
    return {**counts, "gpu_configurations": len(devices), "scenarios": len(scenarios),
            "matched_testbench_gpu_comparison_appids": gpu_comparison_games}
