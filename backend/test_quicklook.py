import subprocess
import sys
import unittest
from pathlib import Path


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
