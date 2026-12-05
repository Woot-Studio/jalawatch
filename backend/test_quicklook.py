import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import h5py
import numpy as np


def write_granule(path, x, y):
    with h5py.File(path, "w") as product:
        grid = product.create_group("/science/LSAR/GCOV/grids/frequencyA")
        grid["xCoordinates"] = x
        grid["yCoordinates"] = y
        grid["projection"] = 4326
        grid["HHHH"] = grid["HVHV"] = [[0.1, 0.2], [0.3, 0.4]]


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
                write_granule(path, x, y)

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

    def test_creates_artifacts_directory(self):
        script = Path(__file__).with_name("quicklook.py")
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "synthetic.h5"
            write_granule(path, [107.30, 107.40], [-6.50, -6.60])
            with h5py.File(path, "r+") as product:
                hh = product["/science/LSAR/GCOV/grids/frequencyA/HHHH"]
                hh.attrs["_FillValue"] = 9999.0
                hh[0, 0] = 9999.0

            result = subprocess.run(
                [sys.executable, str(script), str(path)],
                cwd=tmp,
                capture_output=True,
                text=True,
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            for name in ("quicklook_HH.png", "quicklook_HV.png", "window.npz"):
                self.assertGreater((Path(tmp) / "artifacts" / name).stat().st_size, 0)
            with np.load(Path(tmp) / "artifacts" / "window.npz") as window:
                np.testing.assert_array_equal(window["hh"], [[np.nan, 0.2], [0.3, 0.4]])
                np.testing.assert_array_equal(window["hv"], [[0.1, 0.2], [0.3, 0.4]])

    def test_unusable_band_reports_error_before_writing_artifacts(self):
        script = Path(__file__).with_name("quicklook.py")
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "synthetic.h5"
            write_granule(path, [107.30, 107.40], [-6.50, -6.60])
            with h5py.File(path, "r+") as product:
                product["/science/LSAR/GCOV/grids/frequencyA/HVHV"][:] = [
                    [float("nan"), float("inf")], [0, -9999],
                ]

            result = subprocess.run(
                [sys.executable, str(script), str(path)],
                cwd=tmp,
                capture_output=True,
                text=True,
            )
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("No finite positive HV samples", result.stderr)
            self.assertNotIn("Traceback", result.stderr)
            self.assertFalse((Path(tmp) / "artifacts").exists())
