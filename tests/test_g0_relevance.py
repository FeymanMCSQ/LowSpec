"""Scorer controls with synthetic grades. No product relevance labels."""
from copy import deepcopy
import unittest
from unittest.mock import patch

from scripts.reliability.relevance import (CASES, MATRIX, POLICIES, at_k, load, nomination_pools,
                                           pool, recent_release, score, sha)


class RelevanceTests(unittest.TestCase):
    def test_short_page_and_unretrieved_positive(self):
        result = at_k([21, 22], {21: 2, 22: 0, 23: 3}, 10)
        self.assertEqual(result["precision"], 0.1)
        self.assertEqual(result["poolRecall"], 0.5)
        self.assertGreater(result["ndcg"], 0)
        self.assertLess(result["ndcg"], 0.4)
        self.assertEqual(at_k([23, 21], {21: 2, 23: 3}, 20)["ndcg"], 1)
        self.assertIsNone(at_k([], {1: 0}, 10)["ndcg"])
        self.assertIsNone(at_k([1], {1: 1}, 10)["poolRecall"])

    def test_require_complete_pool(self):
        matrix = dict(queries=[dict(id="q", eligible=2, **{p: dict(appids=[11, 12]) for p in POLICIES})])
        blind = pool(matrix, dict(queries=[dict(id="q", request="test")]))
        self.assertNotIn("current", blind[0])
        template = dict(queries=blind, split="development", matrixSha256LF="unit")
        labels = deepcopy(template)
        labels["adjudication"] = "unit-test"
        with self.assertRaises(ValueError):
            score(matrix, template, labels)
        for item in labels["queries"][0]["items"]:
            item["grade"] = 2
        result = score(matrix, template, labels)
        self.assertEqual(len(result["runs"]), 6)
        self.assertEqual(result["macro"][0]["precision"]["mean"], 0.2)
        labels["queries"][0]["items"].pop()
        with self.assertRaises(ValueError):
            score(matrix, template, labels)
        matrix["queries"][0]["current"]["appids"] = [11, 11]
        with self.assertRaises(ValueError):
            pool(matrix, dict(queries=[dict(id="q", request="test")]))

    def test_require_known_release_year(self):
        self.assertTrue(recent_release("Dec 1, 2020"))
        for unknown in (None, "", "Coming soon", "2019", "2019 or 2021"):
            self.assertFalse(recent_release(unknown))

    def test_validate_extra_nominations_before_scoring(self):
        matrix = load(MATRIX)
        template = dict(queries=pool(matrix, load(CASES)), matrixSha256LF=sha(MATRIX))
        labels = deepcopy(template)
        labels.update(adjudication="unit-test", split="development")
        items = {q["id"]: q["items"] for q in labels["queries"]}
        self.assertEqual(sum(map(len, items.values())), 391)
        for group in items.values():
            for item in group:
                item["grade"] = 0
        # Replay the verified production query once for all test permutations.
        eligible = nomination_pools(matrix, template)
        with patch("scripts.reliability.relevance.nomination_pools", return_value=eligible):
            for key, appid in (
                ("build", 4294967295),  # absent from the catalogue
                ("build", 413150),      # RPG match outside Sandbox
                ("build", 294100),      # Sandbox but outside Best
                ("plan", 391000),       # paid Strategy match
                ("scare", 1072920),     # otherwise eligible Horror, released 2019
            ):
                with self.subTest(key=key, appid=appid):
                    items[key].append(dict(appid=appid, grade=3))
                    with self.assertRaisesRegex(ValueError, f"Ineligible AppID {appid} for {key}"):
                        score(matrix, template, labels)
                    items[key].pop()
            # Last Sandbox page, free Strategy, and a 2020 Horror release.
            for key, appid in (("build", 1913810), ("plan", 2553290), ("scare", 1120560)):
                items[key].append(dict(appid=appid, grade=3))
            result = score(matrix, template, labels)
            for row in result["runs"]:
                if row["query"] in {"build", "plan", "scare"}:
                    self.assertEqual(row["relevantInPool"], 1)
                    self.assertEqual(row["idealDcg"], 7)
                    self.assertEqual(row["poolRecall"], 0)

    def test_reject_unpinned_matrix_for_nominations(self):
        matrix = load(MATRIX)
        matrix["queries"][0]["eligible"] += 1
        with self.assertRaisesRegex(ValueError, "frozen G0"):
            nomination_pools(matrix, {"matrixSha256LF": sha(MATRIX)})
