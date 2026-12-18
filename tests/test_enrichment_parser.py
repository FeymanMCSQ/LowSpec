"""Regression tests for post-MVP Phase 2 deterministic parser & reconciliation improvements."""

import json
import sqlite3
import unittest
from pathlib import Path

from steam_pipeline.normalize import analyse, parse_memory, parse_primary, parse_requirements
from steam_pipeline.reconcile import data_row, reconcile

SCHEMA_SQL = (Path(__file__).resolve().parents[1] / "steam_pipeline/schema.sql").read_text(encoding="utf-8")
REQ_TEXT_SQL = (Path(__file__).resolve().parents[1] / "steam_pipeline/requirement-text.sql").read_text(encoding="utf-8")


class EnrichmentParserTests(unittest.TestCase):
    def test_brand_typos_and_semicolon_shader_model_transfer(self):
        parsed = parse_requirements(
            "Minimum:\nOS: Windows 10\n"
            "Processor: Intel Core i5-7400 CPU @ 3.00GHz ; Shader Model 5\n"
            "Graphics: NVIDIA GForce GTX 1050\n"
            "DirectX: Version 11\n"
        )
        self.assertEqual(parsed["cpu"], ["intel core i5-7400"])
        self.assertEqual(parsed["gpu"]["options"], [{"model": "nvidia gtx 1050", "shader_model": "5"}])
        self.assertEqual(parsed["gpu"]["runtime_api"], "11")
        self.assertIsNone(parsed["ram_mib"])
        self.assertEqual(parsed["unresolved_fields"], [])

    def test_audit_control_1_cpu_clock_and_core_annotations_preserved(self):
        # Leading clock must never be dropped.
        leading = parse_requirements(
            "CPU: 4.0 GHz Intel Core i5-750\n"
            "Graphics: GTX 460\n"
            "Memory: 4 GB RAM\n"
        )
        self.assertEqual(leading["cpu"]["options"], [{"model": "intel core i5-750", "clock_mhz": 4000}])

        # Trailing clock alongside core/thread wrappers must also be preserved.
        wrapped_trailing = parse_requirements(
            "CPU: Intel Core i5-750 (4 cores) @ 4.0 GHz\n"
            "Graphics: GTX 460\n"
            "Memory: 4 GB RAM\n"
        )
        self.assertEqual(
            wrapped_trailing["cpu"]["options"],
            [{"model": "intel core i5-750", "cores": 4, "clock_mhz": 4000}],
        )

        # Core-count words and hardware thread prefixes must be preserved.
        quad = parse_requirements(
            "CPU: Quad-Core Processor Intel Core i5-750\n"
            "Graphics: GTX 460\n"
            "Memory: 4 GB RAM\n"
        )
        self.assertEqual(quad["cpu"]["options"], [{"model": "intel core i5-750", "cores": 4}])

        threads = parse_requirements(
            "CPU: 4 hardware CPU threads - Intel Core i5 750\n"
            "Graphics: GTX 460\n"
            "Memory: 4 GB RAM\n"
        )
        self.assertEqual(threads["cpu"]["options"], [{"model": "intel core i5-750", "threads": 4}])

        # Genuine instruction-set annotations must remain enforced.
        avx = parse_requirements(
            "CPU: Intel Core i5-750 with AVX2\n"
            "Graphics: GTX 460\n"
            "Memory: 4 GB RAM\n"
        )
        self.assertEqual(avx["cpu"]["options"], [{"model": "intel core i5-750", "instruction_sets": ["avx2"]}])

    def test_audit_control_2_shared_vram_never_weakens_branch_or_dedicated_flag(self):
        order_a = parse_requirements(
            "CPU: Intel Core i5-750\n"
            "Graphics: GTX 1060 (6GB VRAM) or RTX 3080, with a minimum of 4GB of VRAM\n"
            "Memory: 4 GB RAM\n"
        )
        self.assertEqual(order_a["gpu"]["options"], [
            {"model": "nvidia gtx 1060", "vram_mib": 6144},
            {"model": "nvidia rtx 3080", "vram_mib": 4096},
        ])

        order_b = parse_requirements(
            "CPU: Intel Core i5-750\n"
            "Graphics: RTX 3080 or GTX 1060 (6GB VRAM), with a minimum of 4GB of VRAM\n"
            "Memory: 4 GB RAM\n"
        )
        self.assertEqual(order_b["gpu"]["options"], [
            {"model": "nvidia rtx 3080", "vram_mib": 4096},
            {"model": "nvidia gtx 1060", "vram_mib": 6144},
        ])

        dedicated_branch = parse_requirements(
            "CPU: Intel Core i5-750\n"
            "Graphics: GTX 1060 (6GB dedicated VRAM) or RTX 3080, with a minimum of 4GB of VRAM\n"
            "Memory: 4 GB RAM\n"
        )
        self.assertEqual(dedicated_branch["gpu"]["options"], [
            {"model": "nvidia gtx 1060", "vram_mib": 6144, "dedicated_memory": True},
            {"model": "nvidia rtx 3080", "vram_mib": 4096},
        ])

        dedicated_tail = parse_requirements(
            "CPU: Intel Core i5-750\n"
            "Graphics: GTX 1060 (6GB VRAM) or RTX 3080, with a minimum of 4GB of dedicated VRAM\n"
            "Memory: 4 GB RAM\n"
        )
        self.assertEqual(dedicated_tail["gpu"]["options"], [
            {"model": "nvidia gtx 1060", "vram_mib": 6144, "dedicated_memory": True},
            {"model": "nvidia rtx 3080", "vram_mib": 4096, "dedicated_memory": True},
        ])

    def test_audit_control_3_shader_model_never_weakened_in_either_order(self):
        order_a = parse_requirements(
            "CPU: Intel Core i5-750; Shader Model 3\n"
            "Graphics: GTX 460 Shader Model 5\n"
            "Memory: 4 GB RAM\n"
        )
        self.assertEqual(order_a["gpu"]["options"], [{"model": "nvidia gtx 460", "shader_model": "5"}])

        order_b = parse_requirements(
            "CPU: Intel Core i5-750; Shader Model 5\n"
            "Graphics: GTX 460 Shader Model 3\n"
            "Memory: 4 GB RAM\n"
        )
        self.assertEqual(order_b["gpu"]["options"], [{"model": "nvidia gtx 460", "shader_model": "5"}])

        minor_version = parse_requirements(
            "CPU: Intel Core i5-750; Shader Model 5.1; Shader Model 3\n"
            "Graphics: GTX 460 Shader Model 5\n"
            "Memory: 4 GB RAM\n"
        )
        self.assertEqual(minor_version["gpu"]["options"], [{"model": "nvidia gtx 460", "shader_model": "5.1"}])

    def test_audit_control_4_database_reconciliation_rejects_conflicting_ram_splice(self):
        db = sqlite3.connect(":memory:")
        db.executescript(SCHEMA_SQL)
        db.executescript(REQ_TEXT_SQL)
        db.execute("INSERT INTO snapshot VALUES ('test', 0)")
        db.execute("INSERT INTO sources VALUES ('steam-primary', 'r1', 'sha1', 'https://example.invalid/1', 'unknown', 'unverified')")
        db.execute("INSERT INTO sources VALUES ('backup-nik', 'r2', 'sha2', 'https://example.invalid/2', 'unknown', 'unverified')")
        db.execute("INSERT INTO games VALUES (999999, 'Synthetic Control', 1, 0, 0, 'steam-primary')")

        primary_text = "CPU: Intel Core i5-750\nGraphics: GTX 460\n"
        backup_text = "CPU: Intel Core i7-8700\nGraphics: GTX 1080\nMemory: 16 GB RAM\n"
        p_parsed, p_ev = analyse(primary_text)
        b_parsed, b_ev = analyse(backup_text)

        db.execute("INSERT INTO requirement_analysis VALUES (?,?,?,?,?,?)",
                   (999999, "windows", "minimum", "steam-primary", json.dumps(p_parsed), json.dumps(p_ev)))
        db.execute("INSERT INTO requirement_analysis VALUES (?,?,?,?,?,?)",
                   (999999, "windows", "minimum", "backup-nik", json.dumps(b_parsed), json.dumps(b_ev)))
        db.execute("INSERT INTO requirements VALUES (?,?,?,?,?,?,?,?,?)",
                   (999999, "windows", "minimum", *data_row("steam-primary", p_parsed)))

        sources = [
            {"id": "steam-primary", "adapter": "steam_full_market"},
            {"id": "backup-nik", "adapter": "nik_davis"},
        ]
        report = {
            "steam-primary": {"selected_records": {"windows_minimum": 1}},
            "backup-nik": {"selected_records": {}},
        }
        reconcile(db, sources, report)

        res = db.execute(
            "SELECT primary_source, selected_source, reason, conflicts, additions FROM requirement_resolution WHERE appid=999999"
        ).fetchone()
        self.assertEqual(res[0], "steam-primary")
        self.assertEqual(res[1], "steam-primary")
        self.assertEqual(res[2], "conflict")
        self.assertEqual(json.loads(res[3]), ["cpu", "gpu"])
        self.assertEqual(json.loads(res[4]), ["ram_mib"])

        req = db.execute(
            "SELECT source_id, cpu, gpu, ram_mib FROM requirements WHERE appid=999999"
        ).fetchone()
        self.assertEqual(req[0], "steam-primary")
        self.assertEqual(json.loads(req[1]), ["intel core i5-750"])
        self.assertEqual(json.loads(req[2]), ["nvidia gtx 460"])
        self.assertIsNone(req[3])

    def test_audit_control_5_parse_primary_remains_frozen(self):
        primary_gpu = parse_primary("Graphics: GForce GTX 1050\n")
        self.assertIsNone(primary_gpu["gpu"])
        self.assertIn("gpu", primary_gpu["unresolved_fields"])

        primary_cpu = parse_primary("CPU: Ryzen3 1200\n")
        self.assertIsNone(primary_cpu["cpu"])
        self.assertIn("cpu", primary_cpu["unresolved_fields"])

        scoped_both = parse_requirements("CPU: Ryzen3 1200\nGraphics: GForce GTX 1050\nMemory: 4 GB RAM\n")
        self.assertEqual(scoped_both["cpu"], ["amd ryzen 3 1200"])
        self.assertEqual(scoped_both["gpu"], ["nvidia gtx 1050"])

    def test_pipe_semicolon_and_inline_vram_alternatives(self):
        sekiro = parse_requirements(
            "Processor: Intel Core i3-2100 | AMD FX-6300\n"
            "Memory: 4 GB RAM\n"
            "Graphics: NVIDIA GeForce GTX 760 | AMD Radeon HD 7950\n"
        )
        self.assertEqual(sekiro["cpu"], ["amd fx-6300", "intel core i3-2100"])
        self.assertEqual(sekiro["gpu"], ["amd radeon hd 7950", "nvidia gtx 760"])
        self.assertEqual(sekiro["ram_mib"], 4096)

        gtav_enh = parse_requirements(
            "Processor: Intel Core i7-4770 | AMD FX-9590\n"
            "Memory: 8 GB RAM\n"
            "Graphics: NVIDIA GeForce GTX 1630 (4GB VRAM) | AMD Radeon RX 6400 (4GB VRAM)\n"
        )
        self.assertEqual(gtav_enh["gpu"]["options"], [
            {"model": "nvidia gtx 1630", "vram_mib": 4096},
            {"model": "amd radeon rx 6400", "vram_mib": 4096},
        ])

        dbd = parse_requirements(
            "Processor: Intel Core i3-4170 or AMD FX-8120\n"
            "Memory: 8 GB RAM\n"
            "Graphics: DX11 Compatible GeForce GTX 460 1GB or AMD HD 6850 1GB\n"
        )
        self.assertEqual(dbd["gpu"]["options"], [
            {"model": "nvidia gtx 460", "vram_mib": 1024, "gpu_api": "11"},
            {"model": "amd radeon hd 6850", "vram_mib": 1024},
        ])
        self.assertEqual(dbd["unresolved_fields"], [])

    def test_mixed_comma_or_and_shared_trailing_vram(self):
        hunt = parse_requirements(
            "Processor: Intel Core i7-7700 / AMD Ryzen 5 2600\n"
            "Memory: 8 GB RAM\n"
            "Graphics: NVIDIA GTX 1650 Super or AMD Radeon RX 5500 XT, with a minimum of 4GB of VRAM\n"
        )
        self.assertEqual(hunt["gpu"]["options"], [
            {"model": "nvidia gtx 1650 super", "vram_mib": 4096},
            {"model": "amd radeon rx 5500xt", "vram_mib": 4096},
        ])

        doom = parse_requirements(
            "Memory: 8 GB RAM\n"
            "Graphics: NVIDIA GeForce GTX 1050Ti (4GB), GTX 1060 (3GB) or AMD Radeon R9 280(3GB), RX 470 (4GB)\n"
        )
        self.assertEqual(len(doom["gpu"]["options"]), 4)
        self.assertEqual(doom["gpu"]["options"][0], {"model": "nvidia gtx 1050 ti", "vram_mib": 4096})

    def test_conservative_os_versioned_ram(self):
        # Always takes the higher Vista/Win7+ minimum, never weakening to XP's lower value.
        self.assertEqual(parse_memory("1.5 GB (Win XP), 2GB (Win Vista/Win 7)", scoped=True), 2048)
        self.assertEqual(parse_memory("1GB Memory (2GB on Vista)", scoped=True), 2048)
        self.assertEqual(parse_memory("6 GB RAM (64-bit)", scoped=True), 6144)
        self.assertEqual(parse_memory("1 GB RAM (2 GB RAM recommended)", scoped=True), 1024)
        # Never guesses conditional integrated-GPU RAM.
        self.assertIsNone(parse_memory("4 GB RAM (6 GB for integrated graphics)", scoped=True))


if __name__ == "__main__":
    unittest.main()
