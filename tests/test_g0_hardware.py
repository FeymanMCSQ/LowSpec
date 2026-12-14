"""G0 denominator and multi-cause accounting controls, independent of release size."""

import unittest

from scripts.reliability.hardware import coverage, cpu_gaps


class HardwareAuditTest(unittest.TestCase):
    def test_reference_only_and_overlapping_family_prefixes(self):
        ids = {key: {"source": "test"} for key in ("intel core ultra one", "intel core two", "three")}
        result = coverage("cpu", ids, {"intel core two": {}}, {"intel core ultra one": {}, "outside": {}})
        self.assertEqual(result["identities"], 3)
        self.assertEqual(result["withReference"], 1)
        self.assertEqual(result["referenceOnlyIds"], ["outside"])
        self.assertEqual(result["missingWithoutSupplement"], 1)
        self.assertEqual(result["missingWithSupplement"], 1)
        self.assertEqual({k: v["identities"] for k, v in result["byFirstMatchingIdPrefix"].items()},
                         {"intel core": 1, "intel core ultra": 1, "other": 1})

    def test_overlap_and_hand_table_override(self):
        result = cpu_gaps({"no_fields": {}, "missing_boost": {"architecture": "zen", "baseMHz": 2000},
                           "from_table": {}}, {"from_table": {}})
        self.assertEqual(result["missingFieldsTogether"], {"architecture+baseMHz+maxMHz": 1, "maxMHz": 1})
        self.assertEqual(sum(result["missingByFirstBlocker"].values()), 2)
        self.assertEqual(result["missingByFirstBlocker"]["architecture"], 1)
