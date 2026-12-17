"""G2a development regressions, including two auditor-supplied controls."""

import json
import sqlite3
import unittest
from contextlib import closing
from unittest.mock import patch

from scripts.reliability.g2a import CASES, tuples
from scripts.reliability.g2a_clauses import cases
from steam_pipeline.build import REQUIREMENT_TEXT_SCHEMA, SCHEMA
from steam_pipeline.ingest import ingest_requirements
from steam_pipeline.normalize import analyse, parse_requirements
from steam_pipeline.reconcile import resolve


class ScopedRequirements(unittest.TestCase):
    def test_clause_punctuation_and_wording(self):
        for key, text, expected, _ in cases():
            with self.subTest(key=key):
                parsed, evidence = analyse(text)
                self.assertEqual(tuples(parsed), set(expected))
                spans = evidence["spans"]
                self.assertTrue(all(0 <= a < b <= len(text) for _, a, b, _ in spans))
                self.assertTrue(all(a[2] <= b[1] for a, b in zip(spans, spans[1:])))
                if key.startswith("sentence-"):
                    self.assertEqual([s[-1] for s in spans], ["required", "optional"])
                    self.assertEqual(text[:spans[0][2]], text.rsplit(". ", 1)[0])
                    self.assertFalse(parsed["unresolved_fields"])

    def test_keep_real_disjunctions_and_unknown_architectures(self):
        for text in ("CPU: AVX2 / SSE2", "CPU: AVX2 or SSE2",
                     "CPU: i5-8250U / Ryzen 5 5600U", "GPU: GTX 660 / UHD 620"):
            spec = parse_requirements(text)[text[:3].lower()]
            self.assertEqual(len(spec if isinstance(spec, list) else spec["options"]), 2)
        parsed = parse_requirements("CPU: x64 / x86 processor with AVX2")
        self.assertFalse(parsed["cpu"]["unparsed_alternative"])
        self.assertIn("cpu", parsed["unresolved_fields"])
        self.assertTrue(parse_requirements("CPU: other / AVX2")["cpu"]["unparsed_alternative"])
        self.assertIsNone(parse_requirements("CPU: AVX2 or SSE2 recommended")["cpu"])

    def test_optional_scopes_do_not_mask_separate_requirements(self):
        for mark in (" / ", " | ", " - ", "。", "；", "? "):
            with self.subTest(mark=mark):
                parsed = parse_requirements("CPU: 4 cores and AVX2 required" + mark + "8 cores preferred.")
                self.assertEqual(tuples(parsed), {"cpu.0.cores=4", "cpu.0.instruction_sets=avx2"})
        self.assertEqual(parse_requirements("RAM: 8 GB required. We recommend 16 GB.")["ram_mib"], 8192)
        self.assertEqual(parse_requirements("GPU: 8 GB recommended. GTX 660 and 4 GB dedicated VRAM.")["gpu"],
                         parse_requirements("GPU: GTX 660 and 4 GB dedicated VRAM")["gpu"])
        separate = parse_requirements("GPU: GTX 660 2 GB\nVRAM: 4 GB\nOptional RAM: 8 GB")
        self.assertEqual(separate["gpu"]["vram_mib"], 4096)

    def test_do_not_invent_shared_capacity_or_promote_an_optional_api(self):
        partial = parse_requirements("GPU: shared memory, OpenGL 4.1")
        self.assertEqual(tuples(partial), {"gpu.0.opengl=4.1"})
        self.assertIn("gpu", partial["unresolved_fields"])
        self.assertIsNone(partial["ram_mib"])
        maximum = parse_requirements("GPU: up to 8 GB shared memory, OpenGL 3.3")
        self.assertEqual(tuples(maximum), {"gpu.0.opengl=3.3"})
        scoped = parse_requirements("GPU: 2 GB shared memory. OpenGL 4.1 recommended.")
        self.assertEqual(tuples(scoped), {"gpu.0.vram_mib=2048", "gpu.0.shared_memory_allowed=true"})
        self.assertEqual(len(parse_requirements("GPU: 2 GB shared memory or OpenGL 4.1")["gpu"]["options"]), 2)

    def test_mixed_constraints_keep_the_required_branch(self):
        for key, text, expected, _ in json.loads(CASES.with_name("g2a-mixed.json").read_bytes()):
            with self.subTest(key=key):
                parsed, evidence = analyse(text)
                self.assertEqual(tuples(parsed), set(expected))
                spans = evidence["spans"]
                self.assertEqual({span[-1] for span in spans}, {"optional", "required"})
                self.assertTrue(all(left[2] <= right[1] for left, right in zip(spans, spans[1:])))
                if key.startswith("audit-"):
                    self.assertEqual(text[spans[0][1]:spans[0][2]], text.split(",")[0])
                    self.assertFalse(parsed["unresolved_fields"])

    def test_named_clock_describes_its_own_processor(self):
        for text in ("CPU: Intel Core i5-8250U (1.60 GHz) | AMD Ryzen 5 5600U (2.3 GHz)",
                     "CPU: i5-6500 CPU @ 3.20GHz | AMD Ryzen 5 2600 @ 3.4 GHz"):
            names = parse_requirements(text)["cpu"]
            self.assertIsInstance(names, list)
            self.assertEqual(len(names), 2)
            self.assertEqual(names, parse_requirements("CPU: " + " | ".join(
                reversed(text.removeprefix("CPU: ").split(" | "))))["cpu"])
        self.assertEqual(parse_requirements("CPU: 3.4 GHz")["cpu"]["options"], [{"clock_mhz": 3400}])

    def test_exposed_field_and_scope_controls(self):
        for case, text, expected, *_ in json.loads(CASES.read_bytes()):
            with self.subTest(case=case):
                self.assertEqual(tuples(parse_requirements(text)), set(expected))

    def test_scope_offsets_and_cache_isolation(self):
        text = "GPU: GTX 660 or UHD 620\nOptional VRAM: 8 GB"
        parsed, evidence = analyse(text)
        self.assertEqual([text[a:b].strip() for _, a, b, _ in evidence["spans"]],
                         ["GPU: GTX 660 or UHD 620", "Optional VRAM: 8 GB"])
        self.assertEqual([s[3] for s in evidence["spans"]], ["required", "optional"])
        base = "GPU: GTX 660 (2 GB) or UHD 620"
        before = json.dumps(parse_requirements(base))
        with_common = parse_requirements(base + "\nDedicated VRAM: 2 GB")
        self.assertTrue(all(item["dedicated_memory"] for item in with_common["gpu"]["options"]))
        self.assertEqual(json.dumps(parse_requirements(base)), before)
        self.assertEqual(parsed["gpu"], ["intel uhd graphics 620", "nvidia gtx 660"])

    def test_shared_and_dedicated_branches_are_separate(self):
        parsed = parse_requirements("GPU: UHD 620 (2 GB shared VRAM) or GTX 660 (2 GB dedicated VRAM)")
        self.assertEqual(parsed["gpu"]["options"], [
            {"model": "intel uhd graphics 620", "vram_mib": 2048, "shared_memory_allowed": True},
            {"model": "nvidia gtx 660", "vram_mib": 2048, "dedicated_memory": True},
        ])
        self.assertIsNone(parsed["ram_mib"])

    def test_optional_and_conflicting_values_never_replace_a_minimum(self):
        self.assertEqual(parse_requirements("RAM: 4 GB\nOptional RAM: 8 GB")["ram_mib"], 4096)
        values, evidence = analyse("RAM: 4 GB\nRAM: 8 GB")
        self.assertEqual([s[3] for s in evidence["spans"]], ["conflict", "conflict"])
        self.assertIsNone(values["ram_mib"])
        self.assertIn("ram", values["unresolved_fields"])
        self.assertIsNone(parse_requirements("RAM: 4 GB or RAM: 8 GB")["ram_mib"])

    def test_ambiguous_scenarios_and_conjunctions_do_not_create_choices(self):
        self.assertIsNone(parse_requirements("GPU: GTX 660 and GTX 970")["gpu"])
        self.assertIsNone(parse_requirements("GPU: GTX 660 for VR only")["gpu"])
        parsed = parse_requirements("RAM: 8 GB or GPU: GTX 970")
        self.assertIsNone(parsed["ram_mib"])
        self.assertIsNone(parsed["gpu"])
        self.assertIsNone(parse_requirements("GPU: 2 GB shared or dedicated VRAM")["ram_mib"])
        self.assertTrue(parse_requirements("GPU: GTX 660 or Radeon 7850 2 GB")["gpu_vram_condition"])

    def test_text_boundaries(self):
        for value in ("Storage: 4 GB", "Shared memory: 4 GB", "Video memory: 4 GB", "4 GB RAM optional"):
            self.assertIsNone(parse_requirements(value)["ram_mib"])
        self.assertIsNone(parse_requirements("GPU: " + "GPU " * 5000)["gpu"])

    def test_pipe_cannot_offer_a_model_as_an_escape_from_a_threshold(self):
        mixed = parse_requirements("CPU: 6 cores / 12 threads | i5-8250U\nGPU: 6 GB VRAM | GTX 660")
        unresolved = {"options": [], "unparsed_alternative": True}
        self.assertEqual(mixed["cpu"], unresolved)
        self.assertIsNone(mixed["gpu"])
        self.assertTrue(mixed["gpu_vram_condition"])
        self.assertEqual(mixed["unresolved_fields"], ["cpu", "gpu"])
        self.assertEqual(parse_requirements("CPU: 3 GHz | Ryzen 5 5600U")["cpu"], unresolved)
        self.assertEqual(parse_requirements("CPU: AVX2 required | i5-8250U")["cpu"], unresolved)
        self.assertEqual(parse_requirements("GPU: GTX 660 | UHD 620")["gpu"],
                         ["intel uhd graphics 620", "nvidia gtx 660"])


class Reconciliation(unittest.TestCase):
    def decision(self, *texts):
        return resolve([(str(index), *analyse(text)) for index, text in enumerate(texts)])

    def test_whole_record_only(self):
        self.assertEqual(self.decision("CPU: i5-8250U", "CPU: i5-8250U\nRAM: 4 GB"),
                         ("1", "superset", [], ["ram_mib"]))
        self.assertEqual(self.decision("CPU: i5-8250U", "GPU: GTX 660", "RAM: 8 GB")[:2],
                         ("0", "no_complete_superset"))
        self.assertEqual(self.decision("RAM: 4 GB", "RAM: 4 GB\nCPU: i5-8250U")[:2], ("0", "no_anchor"))

    def test_conflict_among_supplements_blocks_even_a_complete_donor(self):
        result = self.decision("CPU: i5-8250U", "CPU: i5-8250U\nRAM: 4 GB", "RAM: 8 GB")
        self.assertEqual(result, ("0", "conflict", ["ram_mib"], ["ram_mib"]))
        self.assertEqual(self.decision("GPU: GTX 660", "GPU: GTX 660 or GTX 970\nRAM: 4 GB")[:3],
                         ("0", "conflict", ["gpu"]))

    def test_secondary_cannot_replace_an_occupied_or_version_specific_field(self):
        for tail in ("Optional RAM: 8 GB", "RAM: unknown", "Notes: legacy build", "RAM: 4 GB if integrated"):
            with self.subTest(tail=tail):
                self.assertEqual(self.decision("GPU: GTX 660\n" + tail, "GPU: GTX 660\nRAM: 4 GB")[0], "0")

    def test_private_provenance_and_key_isolation(self):
        primary = "CPU: i5-8250U"
        donor = primary + "\nRAM: 4 GB"
        rows = {"market": [("1", {"windows": {"minimum": primary, "recommended": primary}})],
                "archive": [("1", {"windows": {"minimum": donor}, "mac": {"minimum": "RAM: 8 GB"}})]}
        sources = [{"id": "archive", "adapter": "nik_davis"}, {"id": "market", "adapter": "steam_full_market"}]
        with closing(sqlite3.connect(":memory:")) as db:
            db.executescript(SCHEMA.read_text() + REQUIREMENT_TEXT_SCHEMA.read_text())
            with patch("steam_pipeline.ingest.source_requirements", side_effect=lambda s, p: rows[s["id"]]):
                report = ingest_requirements(db, sources, dict.fromkeys(rows), {1})
            self.assertEqual(db.execute("SELECT platform,tier,source_id,ram_mib FROM requirements ORDER BY 1,2").fetchall(),
                             [("mac", "minimum", "archive", 8192), ("windows", "minimum", "archive", 4096),
                              ("windows", "recommended", "market", None)])
            self.assertEqual(db.execute("SELECT reason FROM requirement_resolution").fetchall(), [("superset",)])
            self.assertEqual(db.execute("SELECT count(*) FROM requirement_text").fetchone(), (4,))
            self.assertEqual(report["market"]["selected_records"]["windows_minimum"], 0)
            self.assertEqual(report["archive"]["selected_records"]["windows_minimum"], 1)
