import csv
import io
import json
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch
from zipfile import ZipFile

from steam_pipeline.build import build, sha256, verify_snapshot
from steam_pipeline.gaming import ingest_gaming
from steam_pipeline.ingest import ingest_benchmarks
from steam_pipeline.inputs import obtain, read_lock
from steam_pipeline.normalize import flatten, model, parse_memory, parse_requirements, tier_texts


class NormalizeTests(unittest.TestCase):
    def test_shared_hardware_names(self):
        cases = json.loads(Path(__file__).with_name("hardware-cases.json").read_text())
        for kind, name, expected in cases:
            with self.subTest(kind=kind, name=name):
                self.assertEqual(model(name, kind), expected)
                if expected:
                    self.assertEqual(model(expected, kind), expected)

    def test_html_and_explicit_alternatives(self):
        result = parse_requirements(flatten("""
            <ul><li><b>Processor:</b> Intel® Core™ i5-8250U or AMD Ryzen 5 5600U</li>
            <li>Memory: 4&nbsp;GB RAM</li><li>Graphics: Intel UHD 620 / Radeon 780M</li>
            <li>Storage: 128 GB available space</li></ul>
        """))
        self.assertEqual(result["cpu"], ["amd ryzen 5 5600u", "intel core i5-8250u"])
        self.assertEqual(result["gpu"], ["amd radeon 780m", "intel uhd graphics 620"])
        self.assertEqual(result["ram_mib"], 4096)

    def test_minimum_and_recommended_in_same_field(self):
        tiers = tier_texts("<b>Minimum System Requirements:</b> 512MB RAM<br>"
                           "<b>Recommended:</b> 2 GB RAM", "")
        self.assertEqual(parse_requirements(tiers["minimum"])["ram_mib"], 512)
        self.assertEqual(parse_requirements(tiers["recommended"])["ram_mib"], 2048)

    def test_explicit_recommended_overrides_embedded_copy(self):
        tiers = tier_texts("<b>Minimum:</b> 512MB RAM<br><b>Recommended:</b> 2 GB RAM", "Memory: 4 GB RAM")
        self.assertEqual(parse_requirements(tiers["recommended"])["ram_mib"], 4096)

    def test_ambiguous_or_unrelated_memory_stays_unknown(self):
        for text in ("4 GB VRAM and 25 GB Storage", "Memory: 4 GB or 8 GB RAM",
                     "Memory: 8 GB RAM with iGPU", "Memory: 8 GB RAM\nMemory: 16 GB RAM",
                     "Video memory: 2 GB RAM", "8 GB RAM if using integrated graphics"):
            with self.subTest(text=text):
                self.assertIsNone(parse_requirements(text)["ram_mib"])

    def test_additional_hardware_notes_block_ram_verdict(self):
        result = parse_requirements("Memory: 8 GB RAM\nAdditional Notes: 16 GB if using integrated graphics")
        self.assertTrue(result["extra_hardware_conditions"])
        self.assertIsNone(result["ram_mib"])

    def test_ram_units_are_normalized_conservatively(self):
        self.assertEqual(parse_memory("1,5 GB RAM"), 1536)
        self.assertEqual(parse_memory("1.1 MiB"), 2)
        self.assertEqual(parse_memory("2 GiB of system memory"), 2048)
        self.assertIsNone(parse_memory("0 MB"))

    def test_qualified_gpu_stays_distinct_from_ram(self):
        result = parse_requirements("Graphics: GeForce GTX 1060 (6 GB VRAM)\nVRAM: 6 GB\nStorage: 20 GB")
        self.assertFalse(result["gpu_vram_condition"])
        self.assertEqual(result["gpu"]["options"], [{"model": "nvidia gtx 1060", "vram_mib": 6144}])
        self.assertEqual(result["gpu"]["vram_mib"], 6144)
        self.assertIsNone(result["ram_mib"])

    def test_generic_cpu_counts_and_frequencies_are_literal_constraints(self):
        self.assertEqual(parse_requirements("CPU: Dual Core 2.4 GHz")["cpu"]["options"],
                         [{"cores": 2, "clock_mhz": 2400}])
        self.assertEqual(parse_requirements("CPU: 4 threads, base clock 1800 MHz")["cpu"]["options"],
                         [{"threads": 4, "base_mhz": 1800}])
        self.assertEqual(parse_requirements("CPU: Intel Core i5")["cpu"]["options"], [{"family": "intel core i5"}])
        self.assertEqual(parse_requirements("CPU: Dual core 2 GHz with SSE2")["cpu"]["options"],
                         [{"cores": 2, "clock_mhz": 2000, "instruction_sets": ["sse2"]}])
        self.assertEqual(parse_requirements("CPU: Intel Core 2 Duo E6300 1.86GHz")["cpu"],
                         ["intel core 2 duo e6300"])

    def test_cross_vendor_lists_and_explicit_alternatives_preserve_vram_scope(self):
        parsed = parse_requirements("CPU: Intel i5-2400, AMD FX-8320\n"
                                    "Graphics: GTX 660 (2 GB) or Radeon 7850 (1 GB)")
        self.assertEqual(parsed["cpu"], ["amd fx-8320", "intel core i5-2400"])
        self.assertEqual(parsed["gpu"]["options"], [
            {"model": "nvidia gtx 660", "vram_mib": 2048},
            {"model": "amd radeon hd 7850", "vram_mib": 1024},
        ])
        self.assertTrue(parse_requirements("Graphics: GTX 660 or Radeon 7850 2 GB")["gpu_vram_condition"])
        self.assertIsNone(parse_requirements("Graphics: GTX 660 and GTX 660 Ti")["gpu"])
        self.assertEqual(parse_requirements("GPU: GTX 660 2GB, Radeon 7850 2GB")["gpu"]["options"][1],
                         {"model": "amd radeon hd 7850", "vram_mib": 2048})

    def test_directx_runtime_api_and_feature_level_have_distinct_meanings(self):
        gpu = parse_requirements("GPU: DirectX 11 compatible card\n"
                                 "DirectX: Version 12 (feature level 11_0)")["gpu"]
        self.assertEqual(gpu["options"], [{"gpu_api": "11"}])
        self.assertEqual(gpu["runtime_api"], "12")
        self.assertEqual(gpu["feature_level"], "11_0")
        self.assertEqual(parse_requirements("DirectX Feature Level: 10.1")["gpu"]["feature_level"], "10_1")
        self.assertTrue(parse_requirements("DirectX: unspecified feature level")["gpu"]["unparsed_feature_level"])

    def test_ram_thresholds_and_legacy_video_card_memory(self):
        self.assertEqual(parse_memory("at least 2097152 KiB"), 2048)
        self.assertEqual(parse_memory("4 GB+"), 4096)
        self.assertEqual(parse_memory("512 MB or higher"), 512)
        self.assertIsNone(parse_memory("4 GB / 8 GB"))
        result = parse_requirements("Video Card: ATI Radeon HD 3870\nMemory: 2GB\nVideo Card Memory: 512 MB")
        self.assertEqual(result["ram_mib"], 2048)
        self.assertEqual(result["gpu"]["vram_mib"], 512)
        self.assertEqual(result["gpu"]["options"], [{"model": "amd radeon hd 3870"}])

    def test_slash_joined_video_memory_and_api_are_conjunctive(self):
        result = parse_requirements("Graphics: 1GB VRAM / DirectX 10+ support")
        self.assertEqual(result["gpu"]["options"], [{"vram_mib": 1024, "gpu_api": "10"}])
        self.assertEqual(parse_requirements("Graphics: 1GB VRAM / OpenGL 3.3")["gpu"]["options"],
                         [{"vram_mib": 1024, "opengl": "3.3"}])

    def test_stardew_valley_keeps_compound_graphics_requirements(self):
        original = ("<b>Minimum:</b><br>Processor: 2 GHz<br>Memory: 2 GB RAM<br>"
                    "Graphics: 256 mb video memory, shader model 3.0+<br>DirectX: Version 10")
        text = tier_texts(original, "")["minimum"]
        parsed = parse_requirements(text)
        self.assertEqual(text.original, original)
        self.assertEqual(parsed["gpu"]["options"], [{"vram_mib": 256, "shader_model": "3.0"}])
        self.assertEqual(parsed["gpu"]["runtime_api"], "10")
        self.assertEqual(parsed["unresolved_fields"], [])

    def test_loose_vendor_separators_and_threshold_notes_keep_named_models(self):
        cpu = parse_requirements("CPU: Intel i3-10100 or higher, for AMD Ryzen 5 2600 or higher")["cpu"]
        self.assertEqual(cpu, ["amd ryzen 5 2600", "intel core i3-10100"])
        gpu = parse_requirements("GPU: GTX 970 or greater (cannot use AMD cards!)")["gpu"]
        self.assertIn({"model": "nvidia gtx 970"}, gpu["options"])
        self.assertEqual(model("Nvidia GeForce 1070 Ti", "gpu"), "nvidia gtx 1070 ti")
        self.assertEqual(parse_requirements("Graphics: 32MB or greater graphics card")["gpu"]["options"],
                         [{"vram_mib": 32}])


def write_csv(path, header, rows):
    with path.open("w", newline="", encoding="utf-8") as file:
        writer = csv.writer(file)
        writer.writerow(header)
        writer.writerows(rows)


def locked(path, identifier, adapter, **extra):
    return {
        "id": identifier, "adapter": adapter, "file": path.name,
        "bytes": path.stat().st_size, "sha256": sha256(path), "revision": "fixture",
        "url": "https://example.test/" + path.name,
        "license": "fixture license", "upstream_rights": "unverified", **extra,
    }


def benchmark_csv(path, rows):
    write_csv(path, ["record_id", "device_name", "backend", "blender_version",
                     "monster_spm", "junkshop_spm", "classroom_spm"], rows)


class PipelineTests(unittest.TestCase):
    def setUp(self):
        self.workspace = tempfile.TemporaryDirectory()
        self.addCleanup(self.workspace.cleanup)
        self.root = Path(self.workspace.name)
        self.raw = self.root / "raw"
        self.raw.mkdir()

    def source_lock(self):
        catalogue = self.raw / "catalogue.csv"
        write_csv(catalogue, ["AppID", "Name", "Windows", "Mac", "Linux", "Genres", "Categories", "Tags"], [
            [3, "Puzzle Game's \x00名", True, True, False, "Puzzle", "Single-player", "Logic,Puzzle"],
            [4, "", True, False, False, "", "", ""],
            [5, "Old game", True, False, True, "Action", "", ""],
        ])
        requirements = self.raw / "requirements.csv"
        write_csv(requirements, ["appid", "pc_req_min", "pc_req_rec"], [
            [3, "CPU: i5-8250U<br>GPU: UHD 620<br>Memory: 4 GB RAM", ""],
            [777, "Memory: 32 GB RAM", ""],
        ])
        nik = self.raw / "nik.zip"
        stream = io.StringIO()
        writer = csv.writer(stream)
        writer.writerow(["steam_appid", "pc_requirements", "mac_requirements", "linux_requirements"])
        writer.writerow([3, repr({"minimum": "Memory: 16 GB"}), repr({"minimum": "Memory: 8 GB"}), "[]"])
        writer.writerow([5, repr({"minimum": "Minimum: 512 MB RAM"}), "[]", "[]"])
        with ZipFile(nik, "w") as archive:
            archive.writestr("requirements.csv", stream.getvalue())
        bench = self.raw / "benchmark.csv"
        benchmark_csv(bench, [[str(i), "Intel Core i5-8250U", "CPU", "4.5.0", i, i, i] for i in (1, 2, 99)])
        lock = {"version": 1, "sources": [
            locked(catalogue, "fronkon", "fronkon"),
            locked(requirements, "full", "steam_full_market"),
            locked(nik, "nik", "nik_davis", member="requirements.csv"),
            locked(bench, "blender", "blender_runs", upstream_rights="verified"),
        ]}
        lock_path = self.root / "sources.lock.json"
        lock_path.write_text(json.dumps(lock))
        return read_lock(lock_path)

    def test_real_build_path_join_priority_integrity_and_sql_replay(self):
        lock = self.source_lock()
        path = build(lock, self.raw, self.root / "out")
        verify_snapshot(path)
        with closing(sqlite3.connect(path / "steam.sqlite")) as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM games").fetchone()[0], 3)
            self.assertEqual(db.execute("SELECT COUNT(*) FROM preferences WHERE appid=3").fetchone()[0], 3)
            self.assertEqual(db.execute("SELECT appid, platform, ram_mib, source_id FROM requirements").fetchall(),
                             [(3, "mac", 8192, "nik"), (3, "windows", 4096, "full"), (5, "windows", 512, "nik")])
            self.assertEqual(db.execute("SELECT score, sample_count FROM benchmarks").fetchone(), (6, 3))
            self.assertEqual(db.execute("SELECT steam_redistribution_verified FROM snapshot").fetchone(), (0,))
            with closing(sqlite3.connect(":memory:")) as imported:
                imported.execute("PRAGMA foreign_keys=ON")
                imported.executescript((path / "d1.sql").read_text())
                for table in ("snapshot", "sources", "games", "preferences", "requirements", "benchmarks",
                              "gaming_observations"):
                    self.assertEqual(imported.execute(f"SELECT * FROM {table} ORDER BY 1, 2").fetchall(),
                                     db.execute(f"SELECT * FROM {table} ORDER BY 1, 2").fetchall())
                self.assertIsNone(imported.execute("PRAGMA foreign_key_check").fetchone())
        report = json.loads((path / "coverage.json").read_text())
        self.assertEqual(report["catalogue"]["missing_names"], 1)
        self.assertEqual(report["requirements_by_source"]["full"]["appids_outside_catalogue"], 1)
        self.assertEqual(report["platform_and_tier"]["windows_minimum"]["all_three_without_extra_conditions"], 1)

    def test_independent_builds_match_and_bad_inputs_preserve_current(self):
        lock = self.source_lock()
        output = self.root / "out"
        first = build(lock, self.raw, output)
        second = build(lock, self.raw, self.root / "new")
        self.assertEqual(first.name, second.name)
        self.assertEqual((first / "checksums.json").read_bytes(), (second / "checksums.json").read_bytes())
        pointer = (output / "current.json").read_bytes()

        catalogue = self.raw / "catalogue.csv"
        catalogue.write_text(catalogue.read_text() + "3,duplicate,True,False,False,,,\n")
        with self.assertRaisesRegex(ValueError, "Missing or invalid"):
            build(lock, self.raw, output)
        lock["sources"][0] = locked(catalogue, "fronkon", "fronkon")
        with self.assertRaisesRegex(ValueError, "duplicate"):
            build(lock, self.raw, output)
        self.assertEqual((output / "current.json").read_bytes(), pointer)
        verify_snapshot(first)

    def test_pinned_download_promotes_only_verified_bytes(self):
        evidence = self.root / "source.csv"
        evidence.write_bytes(b"content")
        source = locked(evidence, "fronkon", "fronkon")

        class Response(io.BytesIO):
            def geturl(self):
                return "https://example.test/file"

        with patch("steam_pipeline.inputs.urlopen", return_value=Response(b"corrupt")):
            with self.assertRaisesRegex(ValueError, "checksum"):
                obtain(self.raw, source, download=True)
        self.assertEqual(list(self.raw.rglob("*.csv")), [])
        with patch("steam_pipeline.inputs.urlopen", return_value=Response(b"content")):
            path = obtain(self.raw, source, download=True)
        self.assertEqual(path.read_bytes(), b"content")
        self.assertEqual(path, obtain(self.raw, source))

    def test_benchmarks_separate_versions_and_backends_and_deduplicate(self):
        lock = self.source_lock()
        path = build(lock, self.raw, self.root / "out")
        benchmark = self.raw / "gpu.csv"
        benchmark_csv(benchmark, [
            ["a", "Radeon 780M", "HIP", "4.5.0", 1, 2, 3],
            ["a", "Radeon 780M", "HIP", "4.5.0", 1, 2, 3],
            ["b", "Radeon 780M", "HIP", "4.5.0", 2, 3, 4],
            ["c", "Radeon 780M", "HIP", "4.5.0", 3, 4, 5],
            ["d", "Radeon 780M", "HIP", "4.5.3 LTS", 3, 4, 5],
        ])
        with closing(sqlite3.connect(path / "steam.sqlite")) as db:
            db.execute("BEGIN")
            report = ingest_benchmarks(db, [{"id": "test"}], {"test": benchmark})
            self.assertEqual(report["unique_runs"], 4)
            self.assertEqual(report["eligible_runs"], 3)
            self.assertEqual(db.execute("SELECT score, sample_count FROM benchmarks WHERE kind='gpu'").fetchall(),
                             [(9, 3)])
            db.rollback()

    def test_gaming_import_retains_measurement_sources_and_excludes_synthetic(self):
        lock = self.source_lock()
        path = build(lock, self.raw, self.root / "out")
        data = self.raw / "gaming.json"
        commit = "1" * 40
        run = {key: "" for key in (
            "date", "resolution", "graphics_preset", "graphics_api", "upscaling", "frame_generation", "driver",
            "testbench_id", "testbench_source_id", "memory_type", "memory_channels", "os_detail", "os_build",
            "proton", "capture_method", "proof_reference", "overclocked",
        )}
        run.update(id="measured", game_id="cyberpunk_2077_benchmark", source="official", game_type="game",
                   synthetic=False, proof_level="raw-log", avg_fps=31.5, memory_gb=8, game_version="test-build",
                   source_file="data/official/rtx_2080_ti/result_sample.yaml",
                   gpu_id="rtx_2080_ti_11gb_zotac_gaming_blower", gpu_name="RTX 2080 Ti", cpu="i5-8250U",
                   os="windows")
        fixture = {
            "_license": {"name": "CC-BY-4.0"}, "metadata": {"commit": commit[:12], "synthetic_data": False},
            "count": 2, "records": [run, {**run, "id": "synthetic", "synthetic": True}],
        }
        data.write_text(json.dumps(fixture))
        source = {"id": "blender", "source_commit": commit}
        with closing(sqlite3.connect(path / "steam.sqlite")) as db:
            report = ingest_gaming(db, [source], {"blender": data})
            self.assertEqual((report["measured_records"], report["excluded_records"]), (1, 1))
            game = db.execute("SELECT appid, scenario, average_fps, proof_url FROM gaming_observations").fetchone()
            self.assertEqual(game[:3], (1091500, "built_in_benchmark", 31.5))
            self.assertIn(commit, game[3])
            fixture["_license"]["name"] = "unknown"
            data.write_text(json.dumps(fixture))
            with self.assertRaisesRegex(ValueError, "source metadata"):
                ingest_gaming(db, [source], {"blender": data})


if __name__ == "__main__":
    unittest.main()
