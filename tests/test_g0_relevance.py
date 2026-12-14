"""Arithmetic-only fixtures. No product relevance labels."""
from copy import deepcopy
import unittest

from scripts.reliability.relevance import POLICIES, at_k, pool, score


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
