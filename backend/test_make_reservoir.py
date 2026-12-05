import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np


SCRIPT = Path(__file__).with_name("make_reservoir.py").resolve()
OUTPUTS = ("reservoir_nisar.geojson", "zones_nisar.geojson")


class ReservoirMaskTests(unittest.TestCase):
    def run_case(self, hh, empty_erosion=False, *, x=None, y=None, epsg=32748):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        (root / "artifacts").mkdir()
        backend = root / "backend"
        backend.mkdir()
        (backend / "zones.geojson").write_text('{"features": []}', encoding="utf-8")
        for name in OUTPUTS:
            (backend / name).write_text("previous output", encoding="utf-8")
        height, width = hh.shape
        np.savez(
            root / "artifacts/window.npz",
            hh=hh,
            x=700000 + 10 * np.arange(width) if x is None else x,
            y=9300000 - 10 * np.arange(height) if y is None else y,
            epsg=epsg,
        )
        args = [str(SCRIPT)]
        if empty_erosion:
            # The 8-pixel opening normally leaves room for the 6-pixel erosion.
            args = [
                "-c",
                "import runpy, sys; import numpy as np; from scipy import ndimage; "
                "ndimage.binary_erosion = lambda mask, **kwargs: np.zeros_like(mask); "
                "runpy.run_path(sys.argv[1], run_name='__main__')",
                str(SCRIPT),
            ]
        result = subprocess.run(
            [sys.executable, *args], cwd=root, capture_output=True, text=True,
        )
        return result, [(backend / name).read_text(encoding="utf-8") for name in OUTPUTS]

    def test_empty_masks_leave_geojson_untouched(self):
        thin_water = np.ones((100, 1550))
        thin_water[40:55, 40:1510] = 0.01
        cases = (
            ("larger than 20000 pixels", np.ones((180, 180)), False),
            ("after closing", np.full((40, 600), 0.01), False),
            ("after opening", thin_water, False),
            ("after erosion", np.full((180, 180), 0.01), True),
        )
        for diagnostic, hh, empty_erosion in cases:
            with self.subTest(diagnostic=diagnostic):
                result, outputs = self.run_case(hh, empty_erosion)
                self.assertNotEqual(result.returncode, 0)
                self.assertEqual(outputs, ["previous output", "previous output"])
                self.assertIn(diagnostic, result.stderr)
                self.assertNotIn("Traceback", result.stderr)

    def test_invalid_grids_leave_geojson_untouched(self):
        hh = np.full((180, 180), 0.01)
        x = 700000 + 10 * np.arange(180, dtype=float)
        irregular_x = x.copy()
        irregular_x[-1] += 1
        invalid_x = x.copy()
        invalid_x[40] = np.nan
        cases = {
            "20 m spacing": {"x": 700000 + 20 * np.arange(180)},
            "irregular spacing": {"x": irregular_x},
            "missing coordinate": {"x": invalid_x},
            "axis length mismatch": {"x": x[:-1]},
            "south-up": {"y": 9300000 + 10 * np.arange(180)},
            "geographic CRS": {"epsg": 4326},
            "US survey feet": {"epsg": 2263},
            "invalid EPSG code": {"epsg": -1},
        }
        for name, grid in cases.items():
            with self.subTest(grid=name):
                result, outputs = self.run_case(hh, **grid)
                self.assertNotEqual(result.returncode, 0)
                self.assertEqual(outputs, ["previous output", "previous output"])
                self.assertIn("uniform north-up 10 m projected grid", result.stderr)
                self.assertNotIn("Traceback", result.stderr)

    def test_valid_mask_writes_reservoir_and_five_zones(self):
        result, outputs = self.run_case(np.full((180, 180), 0.01))
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("reservoir km2 1.4", result.stdout)
        self.assertEqual(json.loads(outputs[0])["geometry"]["type"], "Polygon")
        self.assertEqual(len(json.loads(outputs[1])["features"]), 5)
