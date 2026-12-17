"""Public G2a slash regressions. Each optional variant must preserve the base parse."""
import itertools
import unittest

from steam_pipeline.normalize import parse_requirements

CPU = {"cores": 4, "threads": 8, "instruction_sets": ["avx2"]}
GPU = {"vram_mib": 4096, "dedicated_memory": True, "gpu_api": "11"}


def variants(field):
    value = "8 cores" if field == "cpu" else "8 GB"
    compound = "8 cores / 16 threads" if field == "cpu" else "8 GB VRAM / DX12"
    return [". " + value + " recommended.", ", " + value + " preferred", " (" + value + " optional)",
            "\nRecommended: " + value, "; " + compound + " recommended.", " / " + value + " recommended"]


class SlashRequirements(unittest.TestCase):
    def check(self, field, text, options):
        raw = field.upper() + ": " + text
        base = parse_requirements(raw)
        self.assertEqual(base[field], {"options": options, "unparsed_alternative": False}, raw)
        self.assertFalse(base["gpu_vram_condition"], raw)
        self.assertFalse(base["unresolved_fields"], raw)
        for tail in variants(field):
            self.assertEqual(parse_requirements(raw + tail), base, raw + tail)

    def test_different_attributes_must_hold_on_the_same_device(self):
        for field, tokens, required in [
            ("cpu", ["4 cores", "AVX2 required"], {"cores": 4, "instruction_sets": ["avx2"]}),
            ("cpu", ["4 cores", "8 threads, AVX2 required"], CPU),
            ("cpu", ["4 cores, 8 threads", "AVX2"], CPU),
            ("cpu", ["4 cores", "8 threads", "AVX2 mandatory"], CPU),
            ("cpu", ["2.50 GHz", "4 cores", "8 threads", "AVX2"], {**CPU, "clock_mhz": 2500}),
            ("gpu", ["4 GB dedicated VRAM", "DirectX 11"], GPU),
            ("gpu", ["4 GB dedicated VRAM", "DX11", "Feature level 11.0"], {**GPU, "feature_level": "11_0"}),
            ("gpu", ["1.5 GB shared memory", "OpenGL 3.3"],
             {"vram_mib": 1536, "shared_memory_allowed": True, "opengl": "3.3"}),
        ]:
            for order in itertools.permutations(tokens):
                for separator in (" / ", "/"):
                    with self.subTest(order=order, separator=separator):
                        self.check(field, separator.join(order), [required])

    def test_real_alternatives_keep_their_own_scope(self):
        self.check("cpu", "4 cores / 8 threads, AVX2 required or 6 cores / SSE2",
                   [CPU, {"cores": 6, "instruction_sets": ["sse2"]}])
        self.check("cpu", "4 cores / SSE2 / AVX2", [
            {"cores": 4, "instruction_sets": ["sse2"]}, {"cores": 4, "instruction_sets": ["avx2"]}])
        self.check("gpu", "4 GB dedicated VRAM / DX11 or 2 GB shared VRAM / DX10",
                   [GPU, {"vram_mib": 2048, "shared_memory_allowed": True, "gpu_api": "10"}])
        self.check("gpu", "4 GB dedicated VRAM / DX11 / Vulkan 1.2",
                   [GPU, {"vram_mib": 4096, "dedicated_memory": True, "vulkan": "1.2"}])
        self.check("gpu", "GTX 660 (2 GB) / GTX 970 (4 GB)",
                   [{"model": "nvidia gtx 660", "vram_mib": 2048},
                    {"model": "nvidia gtx 970", "vram_mib": 4096}])
        self.check("cpu", "i5-8250U / Ryzen 5 5600U / AVX2 required", [
            {"model": name, "instruction_sets": ["avx2"]}
            for name in ("intel core i5-8250u", "amd ryzen 5 5600u")])

    def test_optional_insertions_preserve_counts_and_memory(self):
        for text, field, expected in [
            ("CPU: 4 cores / 6 cores optional / 8 threads, AVX2 required", "cpu", CPU),
            ("GPU: 4 GB dedicated VRAM / 6 GB optional / DirectX 11", "gpu", GPU),
        ]:
            self.assertEqual(parse_requirements(text)[field]["options"], [expected])
        for text, tail in [
            ("CPU: 4 cores / AVX2 required", ", 8 cores / 16 threads recommended"),
            ("CPU: 4 cores / AVX2 required", " / 8 cores / 16 threads recommended"),
            ("GPU: 4 GB dedicated VRAM / DX11", ", 8 GB VRAM / DX12 recommended"),
            ("CPU: 4 cores / 6 cores", " / 8 cores recommended"),
        ]:
            self.assertEqual(parse_requirements(text + tail), parse_requirements(text))

    def test_two_independent_lists_are_not_cross_paired(self):
        for text in ("GPU: GTX 660 / 2 GB VRAM / GTX 970 / 4 GB VRAM",
                     "CPU: 4 cores / 8 threads / 6 cores / 12 threads"):
            value = parse_requirements(text)
            self.assertIn(text[:3].lower(), value["unresolved_fields"])
            if text.startswith("CPU"):
                self.assertEqual(value["cpu"], {"options": [], "unparsed_alternative": True})
            else:
                self.assertTrue(value["gpu_vram_condition"])
