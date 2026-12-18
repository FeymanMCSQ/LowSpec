import json
import sqlite3
import unittest

from web.export_catalogue import export_measurements


class MeasurementExport(unittest.TestCase):
    def test_settings_versions_and_proofs_stay_with_each_eligible_run(self):
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.executescript("""
            CREATE TABLE titles(appid);
            INSERT INTO titles VALUES (1);
            CREATE TABLE measurements(appid, cpu, gpu, ram, observation);
            CREATE TABLE gaming_observations(observation_id, appid, cpu_model, gpu_model, ram_mib,
                scenario, average_fps, settings, proof_url, platform);
        """)
        for i, fps in enumerate([21, 61, 70, 80, 90]):
            settings = dict(frame_generation=i == 2, overclocked=i == 3, game_version=i)
            url = "https://example.org/" + str(i) if i != 4 else "http://example.org/"
            db.execute("INSERT INTO gaming_observations VALUES (?, 1, 'cpu', 'gpu', 4096, ?, ?, ?, ?, 'windows')",
                       (i, str(i), fps, json.dumps(settings), url))
        export_measurements(db, db)
        [(payload,)] = db.execute("SELECT observation FROM measurements")
        runs = json.loads(payload)["runs"]
        self.assertEqual([(r["average_fps"], r["scenario"], r["game_version"], r["proof_url"]) for r in runs],
                         [(21, "0", 0, "https://example.org/0"), (61, "1", 1, "https://example.org/1")])
