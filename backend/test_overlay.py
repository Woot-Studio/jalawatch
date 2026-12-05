import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np


class OverlayTest(unittest.TestCase):
    def test_renders_a_small_raster_window(self):
        script = Path(__file__).with_name("overlay.py")
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "artifacts").mkdir()
            (root / "backend").mkdir()
            (root / "web/public/data").mkdir(parents=True)
            np.savez(
                root / "artifacts/window.npz",
                hh=np.full((3, 3), 0.01),
                x=[107.30, 107.31, 107.32],
                y=[-6.50, -6.51, -6.52],
                epsg=4326,
            )
            polygon = [[107.30, -6.50], [107.32, -6.50], [107.32, -6.52],
                       [107.30, -6.52], [107.30, -6.50]]
            (root / "backend/reservoir_nisar.geojson").write_text(
                json.dumps({"geometry": {"type": "Polygon", "coordinates": [polygon]}}),
                encoding="utf-8",
            )
            (root / "web/public/data/cages.geojson").write_text(
                '{"features":[{"geometry":{"type":"Point","coordinates":[107.31,-6.51]}}]}',
                encoding="utf-8",
            )

            result = subprocess.run([sys.executable, str(script)], cwd=root,
                                    capture_output=True, text=True)

            self.assertEqual(result.returncode, 0, result.stderr)
            image = root / "artifacts/real_detection_2026-11-06.png"
            self.assertTrue(image.read_bytes().startswith(b"\x89PNG\r\n\x1a\n"))
