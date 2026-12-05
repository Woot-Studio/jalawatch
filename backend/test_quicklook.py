import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import h5py


class QuicklookCliTests(unittest.TestCase):
    def test_granule_argument_help_and_usage_error(self):
        script = Path(__file__).with_name("quicklook.py")
        for args, status, expected in (
            (["--help"], 0, "Path to a NISAR GCOV .h5 granule"),
            ([], 2, "the following arguments are required: granule_path"),
        ):
            with self.subTest(args=args):
                result = subprocess.run(
                    [sys.executable, str(script), *args],
                    capture_output=True,
                    text=True,
                )
                self.assertEqual(result.returncode, status, result.stderr)
                self.assertIn(expected, result.stdout if status == 0 else result.stderr)
                self.assertNotIn("Traceback", result.stderr)

    def test_granule_outside_jatiluhur_reports_empty_window(self):
        script = Path(__file__).with_name("quicklook.py")
        cases = (
            ([106.0, 106.1], [-6.50, -6.60]),
            ([107.30, 107.40], [-7.00, -7.10]),
        )
        for x, y in cases:
            with self.subTest(x=x, y=y), tempfile.TemporaryDirectory() as tmp:
                path = Path(tmp) / "synthetic.h5"
                with h5py.File(path, "w") as product:
                    grid = product.create_group("/science/LSAR/GCOV/grids/frequencyA")
                    grid["xCoordinates"] = x
                    grid["yCoordinates"] = y
                    grid["projection"] = 4326
                    grid["HHHH"] = grid["HVHV"] = [[0.2, 0.2], [0.2, 0.2]]

                result = subprocess.run(
                    [sys.executable, str(script), str(path)],
                    cwd=tmp,
                    capture_output=True,
                    text=True,
                )
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("No pixels in the Jatiluhur window", result.stderr)
                self.assertNotIn("Traceback", result.stderr)
                self.assertFalse((Path(tmp) / "artifacts").exists())
