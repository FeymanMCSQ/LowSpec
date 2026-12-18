"""Regression tests for post-MVP Phase 2 deterministic parser & reconciliation improvements."""

import unittest

from steam_pipeline.normalize import parse_memory, parse_requirements
from steam_pipeline.reconcile import missing_ram_fill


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

    def test_conservative_os_versioned_ram_and_missing_ram_fill(self):
        # Always takes the higher Vista/Win7+ minimum, never weakening to XP's lower value.
        self.assertEqual(parse_memory("1.5 GB (Win XP), 2GB (Win Vista/Win 7)", scoped=True), 2048)
        self.assertEqual(parse_memory("1GB Memory (2GB on Vista)", scoped=True), 2048)
        self.assertEqual(parse_memory("6 GB RAM (64-bit)", scoped=True), 6144)
        self.assertEqual(parse_memory("1 GB RAM (2 GB RAM recommended)", scoped=True), 1024)
        # Never guesses conditional integrated-GPU RAM.
        self.assertIsNone(parse_memory("4 GB RAM (6 GB for integrated graphics)", scoped=True))

        # missing_ram_fill fills genuinely omitted RAM only when secondary sources agree cleanly.
        primary_absent = ("steam", {"ram_mib": None, "unresolved_fields": [], "extra_hardware_conditions": False}, {"spans": []})
        sec_pcgb = ("pcgb", {"ram_mib": 4096, "extra_hardware_conditions": False}, {"versioned": False})
        self.assertEqual(missing_ram_fill([primary_absent, sec_pcgb]), ("pcgb", 4096))
        sec_conflict = ("nik", {"ram_mib": 8192, "extra_hardware_conditions": False}, {"versioned": False})
        self.assertEqual(missing_ram_fill([primary_absent, sec_pcgb, sec_conflict]), (None, None))
        primary_conditional = ("steam", {"ram_mib": None, "unresolved_fields": ["ram"], "extra_hardware_conditions": True}, {"spans": [("ram", 0, 8, "required")]})
        self.assertEqual(missing_ram_fill([primary_conditional, sec_pcgb]), (None, None))


if __name__ == "__main__":
    unittest.main()
