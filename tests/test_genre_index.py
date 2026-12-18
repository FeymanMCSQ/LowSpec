import unittest

from web.genre_index import classify, release_key, signals


class GenreClassificationTests(unittest.TestCase):
    def test_release_date_and_graded_signals(self):
        self.assertEqual(release_key("Feb 29, 2024"), 20240229)
        for value in (None, "Coming soon", "Feb 29, 2025"):
            self.assertIsNone(release_key(value))
        self.assertEqual(signals(["Sandbox"], {}), 3)
        self.assertEqual(signals(["Other"] * 10 + ["Sandbox"], {}), 1)
        self.assertEqual(signals([], {"Sandbox": 5}), 2)
        self.assertEqual(signals([], {}), 0)

    def test_primary_tags_fill_missing_broad_genres(self):
        labels = classify(["Indie"], ["Action RPG", "RPG", "Dungeon Crawler"], "")
        self.assertTrue({"RPG", "Action RPG", "Dungeon Crawler"} <= labels.keys())
        self.assertNotIn("Simulation", labels)

    def test_tail_mood_does_not_establish_a_broad_genre(self):
        labels = classify(["Simulation"], ["Cooking", "Cute", "Singleplayer", "Funny", "Colorful", "Action"], "")
        self.assertNotIn("Action", labels)

    def test_halloween_cooking_remains_cooking(self):
        labels = classify(["Simulation"], ["Cooking", "Halloween", "Horror", "Cute", "Singleplayer"],
                          "Cook and serve meals at a Halloween restaurant.")
        self.assertIn("Cooking", labels)
        self.assertIn("Simulation", labels)
        self.assertNotIn("Horror", labels)
        self.assertTrue(labels.keys().isdisjoint({"Halloween", "Cute", "Singleplayer"}))

    def test_cooking_and_horror_can_both_be_core_gameplay(self):
        labels = classify(["Simulation"], ["Cooking", "Survival Horror", "Horror", "Comedy"],
                          "Cook meals in a survival horror game and escape the restaurant alive.")
        self.assertTrue({"Cooking", "Horror", "Simulation"} <= labels.keys())

    def test_horror_visual_novel_can_have_several_memberships(self):
        labels = classify(["Adventure"], ["Psychological Horror", "Visual Novel", "Anime", "Horror"],
                          "An interactive horror visual novel with a choice that matters.")
        self.assertTrue({"Adventure", "Visual Novel", "Horror"} <= labels.keys())
        self.assertNotIn("Anime", labels)

    def test_unordered_signals_need_independent_confirmation(self):
        unordered = classify(["Adventure"], ["Horror", "Dark", "Atmospheric"], "", ordered=False)
        self.assertNotIn("Horror", unordered)
        confirmed = classify(["Adventure"], ["Dark", "Horror"], "A horror adventure.", ordered=False)
        self.assertIn("Horror", confirmed)
