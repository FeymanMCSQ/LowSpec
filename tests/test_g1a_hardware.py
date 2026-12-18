"""Portable data integrity tests. Original archive checks run separately."""

import json
from pathlib import Path
import unittest

from prototype.performance.architectures import cpu_family, gpu_family, prior_gpu_admission
from prototype.performance.import_catalogue import generate
from prototype.performance.recovery import (INTEL_BOOST, INTEL_SPLITS, INTEL_THREADS, NO_TURBO,
                                            exact_adapter, partial_gpu, recover_cpu)

ROOT = Path(__file__).resolve().parents[1]
SPEC = json.loads((ROOT / "prototype/performance/specifications.json").read_bytes())
REF = json.loads((ROOT / "prototype/performance/reference.v1.json").read_bytes())
IDS = json.loads((ROOT / "runtime/device-identities.json").read_bytes())


class RecoveryTests(unittest.TestCase):
    def test_source_families(self):
        for text, expected in [
            ("Zen 5 (Granite Ridge)", "zen5"), ("Zen 3+", "zen3+"), ("Zen 5", "zen5"),
            ("Zen 4 + Zen 4c (Phoenix 2)", "zen4+zen4c"), ("Alder Lake-N", "alder-lake-n"),
            ("Alder Lake-U", "alder-lake"), ("Raptor Lake-U Refresh", "raptor-lake"),
            ('"Wolfdale-3M" (45 nm, 1066 MT/s)', "wolfdale"), ("Pineview", "bonnell"),
            ("Kaveri (Steamroller + GCN 1.1)", "steamroller"), ("Ryzen", None),
            ("Meteor Lake (Arrow Lake-H refresh)", None), ("Core", None), ("Zen 5xx", None),
            ("A-Series", None), ("Celeron", None), (None, None),
        ]:
            self.assertEqual(cpu_family(text), expected, text)
            self.assertEqual(cpu_family(expected), expected)

    def test_gpu_aliases_and_model_boundary(self):
        for values, expected in [
            (["RDNA 1.0", "rdna", "rdna1"], "rdna1"), (["RDNA 2.0", "rdna2"], "rdna2"),
            (["RDNA 3.0", "rdna3"], "rdna3"), (["RDNA 3.5", "rdna35"], "rdna35"),
            (["GCN 4.0", "GCN 4 GloFo 14LPP", "gcn4"], "gcn4"),
            (["Alchemist", "Xe-HPG"], "xe-hpg"), (["Battlemage", "Xe2-HPG"], "xe2-hpg"),
            (["Terascale 2 (40 nm)", "terascale2"], "terascale2"),
            (["Maxwell 2.0", "maxwell2"], "maxwell2"),
            (["RDNA 3.1", "GCN 4.3", "TeraScale 5", "Alchemist Server", "", None], None),
        ]:
            for text in values:
                self.assertEqual(gpu_family(text), expected, text)
            self.assertEqual(gpu_family(expected), expected)
        self.assertTrue(prior_gpu_admission("rdna 2"))
        self.assertFalse(prior_gpu_admission("rdna 2.0"))

    def test_no_cross_variant_fill(self):
        self.assertIsNone(partial_gpu({"slug": "empty"}, "test", True))
        a = partial_gpu({"slug": "mobile", "memory_type": "DDR3", "memory_gb": 4,
                         "base_clock_mhz": 500, "boost_clock_mhz": 400}, "test", True)
        self.assertTrue(a["evidenceOnly"] and a["rejectedBoost"])
        for field in ("memory", "vramMiB", "clockMHz", "maxMHz"):
            self.assertNotIn(field, a)
        b = partial_gpu({"slug": "board", "memory_type": "GDDR5", "memory_size_gb": 0.5,
                         "boost_clock_mhz": 1000}, "test", False)
        self.assertEqual(b["vramMiB"], 512)
        self.assertNotIn("baseMHz", b)
        self.assertEqual(recover_cpu("unknown", {"cores": 4}, {}), {"evidenceOnly": True, "cores": 4})
        self.assertIsNone(recover_cpu("unknown", {"architecture": "Atom"}, {}))

    def test_chart_and_unknown_clocks(self):
        for key in NO_TURBO:
            self.assertEqual(SPEC["cpu"][key]["boostStatus"], "inapplicable")
            self.assertNotIn("maxMHz", SPEC["cpu"][key])
        part = SPEC["cpu"]["intel core i3-6100t"]
        self.assertNotIn("boostStatus", part)
        self.assertNotIn("maxMHz", part)
        for key, (_, p, e, threads) in INTEL_SPLITS.items():
            part = SPEC["cpu"][key]
            self.assertEqual((part["cores"], part["threads"]), (p + e, threads))
        for field, table in [("maxMHz", INTEL_BOOST), ("threads", INTEL_THREADS)]:
            for key, value in table.items():
                self.assertEqual(SPEC["cpu"][key][field], value)

    def test_scoped_shared_memory(self):
        sources = json.loads((ROOT / "prototype/performance/host-evidence.json").read_bytes())
        self.assertEqual(SPEC["hostSources"], sources["sources"])
        for cpu, host in sources["hosts"].items():
            variant, = (v for v in SPEC["gpu"][host["gpu"]] if v.get("hostCpu") == cpu)
            self.assertTrue(variant["evidenceOnly"])
            self.assertEqual(variant["memory"], "shared")
            for field in ("vramMiB", "memoryGBps", "clockMHz"):
                self.assertNotIn(field, variant)
            self.assertEqual(set(host) - {"fieldSources", "notes"}, set(host["fieldSources"]))
            for field, keys in host["fieldSources"].items():
                self.assertTrue(keys and set(keys) <= sources["sources"].keys())
                if field != "gpu":
                    self.assertEqual(variant[field], host[field])
        self.assertEqual(SPEC["cpu"]["intel n100"]["performanceCores"], 0)
        self.assertEqual(SPEC["cpu"]["intel n100"]["efficiencyCores"], 4)
        self.assertEqual(SPEC["cpu"]["amd ryzen 5 9600x"]["architecture"], "zen5")
        self.assertIsNone(sources["hosts"]["intel n100"]["baseMHz"])
        self.assertIsNone(sources["hosts"]["amd ryzen 5 9600x"]["maxMHz"])

    def test_links_and_duplicates(self):
        self.assertEqual(exact_adapter("Iris Xe (80 EU)"), "intel iris xe 80 eu")
        self.assertEqual(exact_adapter("Iris Pro 6200"), "intel iris pro graphics 6200")
        for name in ("Radeon Graphics", "Intel UHD Graphics", "Iris Xe", "Iris Xe (72 EU)"):
            self.assertIsNone(exact_adapter(name))
        self.assertEqual(set(SPEC["cpuVariantIds"]), {"amd ryzen 5 1600", "amd athlon 64 x2 5400+"})
        for key, items in SPEC["gpu"].items():
            self.assertEqual(len(items), len({json.dumps(v, sort_keys=True) for v in items}), key)

    def test_every_remaining_exclusion_stays_out_of_model(self):
        # Post-MVP Phase 1 added documented required-model CPUs/GPUs to cpu.tsv/gpu.tsv.
        # Every remaining excluded identity must still remain evidenceOnly with sources and no derived estimates.
        for kind, max_count in (("cpu", 1476), ("gpu", 560)):
            excluded = IDS[kind].keys() - REF[kind].keys()
            self.assertLessEqual(len(excluded), max_count)
            self.assertGreater(len(excluded), 0)
            for key in excluded & SPEC[kind].keys():
                records = SPEC[kind][key]
                for row in [records] if kind == "cpu" else records:
                    self.assertTrue(row["evidenceOnly"] and row["sources"], key)
                    self.assertNotIn("derived", row)
                    if row.get("baseMHz") and row.get("maxMHz"):
                        self.assertLessEqual(row["baseMHz"], row["maxMHz"])

    def test_bad_archive_pin_is_rejected_before_reading_rows(self):
        with self.assertRaisesRegex(ValueError, "Unexpected techapi"):
            generate(Path(__file__), None, None)
