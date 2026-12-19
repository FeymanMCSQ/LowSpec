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

    def test_scoped_cpu_clock_distinguishes_descriptive_from_mandatory_threshold(self):
        # Mandatory clock above i5-750 stock base (2660 MHz) must be preserved on trailing "or faster".
        trailing_mandatory = parse_requirements(
            "CPU: Intel Core i5-750 @ 4.0 GHz or faster\n"
            "Graphics: GTX 460\n"
            "Memory: 4 GB RAM\n"
        )
        self.assertEqual(
            trailing_mandatory["cpu"]["options"],
            [{"model": "intel core i5-750", "clock_mhz": 4000}],
        )

        # Verified stock SKU clock (i5-7400 base = 3000 MHz) remains descriptive.
        descriptive = parse_requirements(
            "CPU: Intel Core i5-7400 CPU @ 3.00GHz\n"
            "Graphics: GTX 1050\n"
            "Memory: 4 GB RAM\n"
        )
        self.assertEqual(descriptive["cpu"], ["intel core i5-7400"])

        # Leading clock remains strictly preserved.
        leading = parse_requirements(
            "CPU: 2.66 GHz Intel Core2 Duo E6750 or 2.8 GHz AMD Athlon 64 X2 5600+\n"
            "Graphics: GTX 460\n"
            "Memory: 2 GB RAM\n"
        )
        self.assertEqual(leading["cpu"]["options"][0], {"model": "intel core 2 duo e6750", "clock_mhz": 2660})

    def test_recurring_p0_p1_gpu_and_cpu_patterns(self):
        # EA vendor-labelled GPU and CPU lines
        bf1 = parse_requirements(
            "Processor: Processor (AMD): AMD FX-6350 Processor (Intel): Intel Core i5 6600K\n"
            "Memory: 8 GB RAM\n"
            "Graphics: Graphics card (AMD): AMD Radeon HD 7850 2GB Graphics card (NVIDIA): NVIDIA GeForce GTX 660 2GB\n"
        )
        self.assertEqual(bf1["cpu"], ["amd fx-6350", "intel core i5-6600k"])
        self.assertEqual(bf1["gpu"]["options"], [
            {"model": "amd radeon hd 7850", "vram_mib": 2048},
            {"model": "nvidia gtx 660", "vram_mib": 2048},
        ])

        # Trailing parenthesized Vulkan applies to both branches; bare-space "with 3GB VRAM" stays branch-scoped with gpu_vram_condition=True
        detroit = parse_requirements(
            "Processor: Intel Core i5-2300 @ 2.8 GHz\n"
            "Memory: 8 GB RAM\n"
            "Graphics: Nvidia GeForce GTX 780 or AMD HD 7950 with 3GB VRAM minimum (Support of Vulkan 1.1 required)\n"
        )
        self.assertEqual(detroit["gpu"]["options"], [
            {"model": "nvidia gtx 780", "vulkan": "1.1"},
            {"model": "amd radeon hd 7950", "vram_mib": 3072, "vulkan": "1.1"},
        ])
        self.assertTrue(detroit["gpu_vram_condition"])

        # Exact SKU "series" allowed, generation wildcard "GTX 700 series" remains unresolved
        z1 = parse_requirements("Processor: Intel Core i5-4460\nMemory: 6 GB RAM\nGraphics: nVidia GeForce GTX 460 series or higher\n")
        self.assertEqual(z1["gpu"], ["nvidia gtx 460"])
        raft = parse_requirements("Processor: Intel Core i5-4460\nMemory: 6 GB RAM\nGraphics: GeForce GTX 700 series or similar\n")
        self.assertIsNone(raft["gpu"])
        self.assertIn("gpu", raft["unresolved_fields"])

        # Comma-VRAM, "VRAM X GB", "(AMD or NVIDIA equivalent)", leading resolution, and pipe + "or equivalent"
        stray = parse_requirements("Memory: 8 GB RAM\nGraphics: NVIDIA GeForce GTX 650 Ti, 2 GB | AMD Radeon R7 360, 2 GB\n")
        self.assertEqual(stray["gpu"]["options"], [
            {"model": "nvidia gtx 650 ti", "vram_mib": 2048},
            {"model": "amd radeon r7 360", "vram_mib": 2048},
        ])
        nier = parse_requirements("Memory: 4 GB RAM\nGraphics: NVIDIA GeForce GTX 770 VRAM 2GB or AMD Radeon R9 270X VRAM 2GB\n")
        self.assertEqual(nier["gpu"]["options"], [
            {"model": "nvidia gtx 770", "vram_mib": 2048},
            {"model": "amd radeon r9 270x", "vram_mib": 2048},
        ])
        oni = parse_requirements("Memory: 4 GB RAM\nGraphics: Intel HD 4600 (AMD or NVIDIA equivalent)\n")
        self.assertEqual(oni["gpu"], ["intel hd graphics 4600"])
        hff = parse_requirements(
            "Processor: Intel Core2 Duo E6750 (2 * 2660) or equivalent | AMD Athlon 64 X2 Dual Core 6000+ (2 * 3000) or equivalent\n"
            "Memory: 1024 MB RAM\n"
            "Graphics: GeForce GT 740 (2048 MB) or equivalent | Radeon HD 5770 (1024 MB)\n"
        )
        self.assertFalse(hff["cpu"]["unparsed_alternative"])
        self.assertFalse(hff["gpu"]["unparsed_alternative"])

    def test_catalogue_classifications_and_external_supplement_provenance(self):
        root = Path(__file__).resolve().parents[1]
        cls = json.loads((root / "web/catalogue-classifications.json").read_text(encoding="utf-8"))
        by_id = {e["appid"]: e for e in cls["entries"]}
        for dlc_id in (488821, 488822, 488823, 488824, 849163, 849165, 849168, 849176, 10190):
            self.assertIn(dlc_id, by_id, f"Missing confirmed DLC/redirect AppID {dlc_id}")
            self.assertTrue(by_id[dlc_id]["exclude_from_recommendations"])
            self.assertTrue(by_id[dlc_id]["source_url"].startswith("https://"))
            self.assertTrue(by_id[dlc_id]["retrieved_at"])

        ext = json.loads((root / "web/external-requirements-supplement.json").read_text(encoding="utf-8"))
        self.assertGreater(len(ext["entries"]), 0)
        required_keys = {
            "appid", "platform", "tier", "edition", "evidence_category",
            "source_id", "source_name", "source_url", "retrieved_at",
            "confidence", "apply_mode", "parsed", "reason",
        }
        for entry in ext["entries"]:
            self.assertTrue(required_keys.issubset(entry.keys()))
            self.assertTrue(entry["source_url"].startswith("https://"))
            self.assertNotIn("min_text_private", entry)
            self.assertNotIn("original_text", entry)

        ext_by_id = {e["appid"]: e for e in ext["entries"]}
        # Project Zomboid (108600): preserves dedicated_memory=True, 4 GiB VRAM, OpenGL 2.1, and unparsed=True (GLSL 1.2)
        pz = ext_by_id[108600]["parsed"]["gpu"]["options"][0]
        self.assertEqual(pz["vram_mib"], 4096)
        self.assertTrue(pz["dedicated_memory"])
        self.assertEqual(pz["opengl"], "2.1")
        self.assertTrue(pz["unparsed"])

        # World of Warships (552990): omits audio-row DX11 from graphics runtime_api
        wows_gpu = ext_by_id[552990]["parsed"]["gpu"]
        self.assertNotIn("runtime_api", wows_gpu)
        self.assertEqual(ext_by_id[552990]["parsed"]["ram_mib"], 6144)

    def test_gpu_pipe_mandatory_and_branch_scoped_vram(self):
        # Bare and versioned Vulkan / OpenGL after pipe conjoin onto the GPU model
        bare_vk = parse_requirements("CPU: Intel Core 2 Duo E8400\nGraphics: Intel HD 4000 | Vulkan required\nMemory: 2 GB RAM\n")
        self.assertEqual(bare_vk["gpu"]["options"], [{"model": "intel hd graphics 4000", "vulkan": True}])
        self.assertFalse(bare_vk["gpu"]["unparsed_alternative"])

        ver_vk = parse_requirements("CPU: Intel Core 2 Duo E8400\nGraphics: Intel HD 4000 | Vulkan 1.2 required\nMemory: 2 GB RAM\n")
        self.assertEqual(ver_vk["gpu"]["options"], [{"model": "intel hd graphics 4000", "vulkan": "1.2"}])

        ver_gl = parse_requirements("CPU: Intel Core 2 Duo E8400\nGraphics: Intel HD 4000 | OpenGL 4.5 required\nMemory: 2 GB RAM\n")
        self.assertEqual(ver_gl["gpu"]["options"], [{"model": "intel hd graphics 4000", "opengl": "4.5"}])

        # Unrepresentable mandatory wording after pipe abstains instead of keeping HD 4000 alone
        ded_pipe = parse_requirements("CPU: Intel Core 2 Duo E8400\nGraphics: Intel HD 4000 | dedicated GPU required\nMemory: 2 GB RAM\n")
        self.assertIsNone(ded_pipe["gpu"])

        # True alternative pipe lists continue to parse
        alt_pipe = parse_requirements("CPU: Intel Core 2 Duo E8400\nGraphics: GTX 660 | Intel HD 4000\nMemory: 2 GB RAM\n")
        self.assertEqual(alt_pipe["gpu"], ["intel hd graphics 4000", "nvidia gtx 660"])

        # Bare-space "with <VRAM>" on the second branch must NOT bleed onto the first branch
        fwd = parse_requirements("CPU: Intel Core 2 Duo E8400\nGraphics: Intel HD 4000 or GTX 660 with 2 GB dedicated VRAM\nMemory: 2 GB RAM\n")
        rev = parse_requirements("CPU: Intel Core 2 Duo E8400\nGraphics: GTX 660 with 2 GB dedicated VRAM or Intel HD 4000\nMemory: 2 GB RAM\n")
        self.assertEqual(fwd["gpu"]["options"], [
            {"model": "intel hd graphics 4000"},
            {"model": "nvidia gtx 660", "vram_mib": 2048, "dedicated_memory": True},
        ])
        self.assertTrue(fwd["gpu_vram_condition"])
        self.assertEqual(rev["gpu"]["options"], [
            {"model": "nvidia gtx 660", "vram_mib": 2048, "dedicated_memory": True},
            {"model": "intel hd graphics 4000"},
        ])
        self.assertFalse(rev["gpu_vram_condition"])

        # Per-branch VRAM values must not be overwritten in either order
        b_fwd = parse_requirements("CPU: Intel Core 2 Duo E8400\nGraphics: GTX 460 with 1 GB VRAM or GTX 660 with 2 GB VRAM\nMemory: 2 GB RAM\n")
        b_rev = parse_requirements("CPU: Intel Core 2 Duo E8400\nGraphics: GTX 660 with 2 GB VRAM or GTX 460 with 1 GB VRAM\nMemory: 2 GB RAM\n")
        self.assertEqual(b_fwd["gpu"]["options"], [
            {"model": "nvidia gtx 460", "vram_mib": 1024},
            {"model": "nvidia gtx 660", "vram_mib": 2048},
        ])
        self.assertEqual(b_rev["gpu"]["options"], [
            {"model": "nvidia gtx 660", "vram_mib": 2048},
            {"model": "nvidia gtx 460", "vram_mib": 1024},
        ])

        # Comma-separated global minimum still applies without weakening explicit higher branch VRAM
        g_fwd = parse_requirements("CPU: Intel Core 2 Duo E8400\nGraphics: GTX 1060 (6GB VRAM) or RTX 3080, with a minimum of 4GB of VRAM\nMemory: 2 GB RAM\n")
        g_rev = parse_requirements("CPU: Intel Core 2 Duo E8400\nGraphics: RTX 3080 or GTX 1060 (6GB VRAM), with a minimum of 4GB of VRAM\nMemory: 2 GB RAM\n")
        self.assertEqual(g_fwd["gpu"]["options"], [
            {"model": "nvidia gtx 1060", "vram_mib": 6144},
            {"model": "nvidia rtx 3080", "vram_mib": 4096},
        ])
        self.assertEqual(g_rev["gpu"]["options"], [
            {"model": "nvidia rtx 3080", "vram_mib": 4096},
            {"model": "nvidia gtx 1060", "vram_mib": 6144},
        ])

        # Leading "Dedicated graphics card with 4 GB of VRAM..." preserves dedicated_memory AND unparsed GLSL
        pz_parsed = parse_requirements(
            "Processor: Intel 2.77GHz Quad-core\n"
            "Memory: 8 GB RAM\n"
            "Graphics: Dedicated graphics card with 4 GB of VRAM minimum, OpenGL 2.1 and GLSL 1.2 support\n"
        )
        self.assertEqual(pz_parsed["gpu"]["options"], [
            {"vram_mib": 4096, "dedicated_memory": True, "opengl": "2.1", "unparsed": True},
        ])


if __name__ == "__main__":
    unittest.main()
