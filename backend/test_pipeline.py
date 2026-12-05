"""Checks real HDF5 input path separately from the seeded demo generator."""
import csv
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stderr
from io import StringIO
from unittest.mock import patch
from types import SimpleNamespace
from pathlib import Path
import h5py
import numpy as np
import rasterio
from pyproj import Transformer
from shapely.geometry import box, mapping, shape
import jalawatch as jw

class PipelineTest(unittest.TestCase):
    def test_pipeline_distinguishes_missing_radar_data_from_no_detections(self):
        crs = jw.CRS.from_epsg(32748)
        unproject = Transformer.from_crs(crs, 4326, always_xy=True).transform
        reservoir = jw.transform_geometry(unproject, box(500000, 9199980, 500020, 9200000))
        affine = jw.from_origin(500000, 9200000, 10, 10)
        args = SimpleNamespace(filter_size=1, water_db=-16, target_db=-10,
                               min_pixels=1, cage_area=100)

        hh = np.array([[np.nan, 0.001], [np.nan, 0.001]])
        hv = np.array([[0.001, np.nan], [0.001, np.nan]])
        with self.assertRaisesRegex(ValueError, 'No usable HH/HV samples'):
            jw.pipeline(hh, hv, affine, crs, reservoir, args)

        water_only = np.full((2, 2), 0.001)
        records, water, _, _ = jw.pipeline(water_only, water_only, affine, crs, reservoir, args)
        self.assertEqual(records, [])
        self.assertTrue(water.all())

    def test_cli_output_destinations(self):
        with tempfile.TemporaryDirectory() as tmp:
            raw = Path(tmp)
            (raw / 'input.h5').touch()
            override = Path('custom output')
            cases = [
                (['--demo'], jw.ROOT / 'artifacts/demo'),
                (['--raw', str(raw)], jw.ROOT / 'web/public/data'),
                (['--demo', '--output', str(override)], override),
                (['--raw', str(raw), '--output', str(override)], override),
            ]
            for options, expected in cases:
                with (
                    self.subTest(options=options),
                    patch.object(sys, 'argv', ['jalawatch', *options]),
                    patch.object(jw, 'LABEL', jw.LABEL),
                    patch.object(jw, 'NOTE', jw.NOTE),
                    patch.object(jw, 'read_gcov', return_value=(None, None, None, None, '2026-10-14')),
                    patch.object(jw, 'publish') as publish,
                ):
                    if '--demo' in options:
                        jw.main()
                    else:
                        with patch.object(jw, 'pipeline', return_value=([], None, None, None)):
                            jw.main()
                    self.assertEqual(publish.call_count, 1)
                    self.assertEqual(publish.call_args.args[3], expected)

    def test_density_grid_does_not_bin_points_outside_north_or_west_edge(self):
        crs = jw.CRS.from_epsg(32748)
        unproject = Transformer.from_crs(crs, 4326, always_xy=True).transform
        reservoir = jw.transform_geometry(unproject, box(499990, 9199970, 500030, 9200010))
        zones = {'features': [{'geometry': mapping(reservoir), 'properties': {
            'id': 'zone', 'name': 'Zone', 'limit': 100, 'area_ha': 1,
        }}]}
        records = [
            {'geometry': jw.transform_geometry(unproject, box(x-1, y-1, x+1, y+1)),
             'count': count, 'area_m2': 4}
            for x, y, count in (
                (499995, 9199995, 10), (500005, 9200005, 20), (500005, 9199995, 3),
            )
        ]
        affine = jw.from_origin(500000, 9200000, 10, 10)
        snapshots = [('2026-10-14', records, np.ones((2, 2), dtype=bool), affine, crs)]
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp)
            jw.publish(snapshots, reservoir, zones, out,
                       SimpleNamespace(demo=False, density_sigma=0.01))
            with rasterio.open(out/'density-2026-10-14.tif') as raster:
                np.testing.assert_array_equal(raster.read(1), [[3, 0], [0, 0]])

    def test_cli_preserves_utf8_place_names(self):
        names = ['São Paulo', '東京']
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            zones_path = root / 'zones.geojson'
            reservoir_path = root / 'reservoir.geojson'
            out = root / 'out'
            zones = json.loads((jw.ROOT / 'backend/zones.geojson').read_text(encoding='utf-8'))
            for feature, name in zip(zones['features'], names):
                feature['properties']['name'] = name
            zones_path.write_text(json.dumps(zones, ensure_ascii=False), encoding='utf-8')
            reservoir = {
                'type': 'Feature',
                'properties': {'name': names[1]},
                'geometry': mapping(jw.load_geometry(jw.ROOT / 'backend/reservoir.geojson')),
            }
            reservoir_path.write_text(json.dumps(reservoir, ensure_ascii=False), encoding='utf-8')

            result = subprocess.run(
                [sys.executable, '-X', 'utf8=0', str(jw.ROOT / 'backend/jalawatch.py'),
                 '--demo', '--reservoir', str(reservoir_path), '--zones', str(zones_path),
                 '--output', str(out)],
                env={
                    **os.environ,
                    'LC_ALL': 'C',
                    'PYTHONCOERCECLOCALE': '0',
                    'PYTHONIOENCODING': 'utf-8',
                },
                capture_output=True, encoding='utf-8',
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            expected = [feature['properties']['name'] for feature in zones['features']]
            summary = json.loads((out / 'summary.json').read_text(encoding='utf-8'))
            self.assertEqual([zone['name'] for zone in summary['snapshots'][0]['zones']], expected)
            exported = json.loads((out / 'zones.geojson').read_text(encoding='utf-8'))
            self.assertEqual([feature['properties']['name'] for feature in exported['features']], expected)
            with (out / 'counts.csv').open(encoding='utf-8', newline='') as csv_file:
                self.assertEqual([row['name'] for row in csv.DictReader(csv_file)],
                                 expected * len(summary['snapshots']))

    def test_read_gcov_rejects_invalid_metadata_date(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'NISAR_20261106.h5'
            with h5py.File(path, 'w') as product:
                grid = product.create_group('/science/LSAR/GCOV/grids/frequencyA')
                for name, value in {
                    'HHHH': [[0.25]], 'HVHV': [[0.125]],
                    'xCoordinates': [500000], 'yCoordinates': [9200000],
                    'xCoordinateSpacing': 10, 'yCoordinateSpacing': -10,
                    'projection': 32748,
                }.items():
                    grid[name] = value
                product['/science/LSAR/identification/zeroDopplerStartTime'] = b'2026-02-29T12:00:00'

            with self.assertRaisesRegex(ValueError, 'zeroDopplerStartTime'):
                jw.read_gcov(path)

    def test_read_gcov_validates_coordinate_metadata(self):
        metadata = {
            'xCoordinates': [500000, 500020, 500040],
            'yCoordinates': [9200000, 9199970],
            'xCoordinateSpacing': 20,
            'yCoordinateSpacing': -30,
            'projection': 32748,
        }
        invalid_cases = (
            ('xCoordinates', [500000, 500020], 'coordinate axes'),
            ('yCoordinates', [[9200000, 9199970]], 'coordinate axes'),
            ('yCoordinates', [], 'coordinate axes'),
            ('xCoordinates', [np.nan, 500020, 500040], 'finite'),
            ('xCoordinates', [500000, np.nan, 500040], 'finite'),
            ('yCoordinates', [np.inf, 9199970], 'finite'),
            ('xCoordinates', [500000, 500028, 500040], 'xCoordinates.*spacing'),
            ('yCoordinates', [9200000, 9199960], 'yCoordinates.*spacing'),
            ('xCoordinateSpacing', np.nan, 'finite'),
            ('yCoordinateSpacing', -np.inf, 'finite'),
            ('projection', 4326, 'projected'),
        )
        def write_product(path, coordinates, external=False):
            with h5py.File(path, 'w') as product:
                grid = product.create_group('/science/LSAR/GCOV/grids/frequencyA')
                for band, value in (('HHHH', 0.25), ('HVHV', 0.125)):
                    if external:
                        storage = str(path.with_name(f'{band}.raw'))
                        grid.create_dataset(band, (2, 3), dtype='f8',
                                            external=[(storage, 0, h5py.h5f.UNLIMITED)])
                    else:
                        grid[band] = np.full((2, 3), value)
                for name, value in coordinates.items():
                    grid[name] = value

        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'NISAR_20261014.h5'
            for dtype in (np.float32, np.float64):
                with self.subTest(dtype=dtype):
                    # Fractional spacings round at projected coordinate magnitudes.
                    dx, dy = 20.01, -30.4
                    write_product(path, {
                        **metadata,
                        'xCoordinates': (500000 + np.arange(3) * dx).astype(dtype),
                        'yCoordinates': (9200000 + np.arange(2) * dy).astype(dtype),
                        'xCoordinateSpacing': dx,
                        'yCoordinateSpacing': dy,
                    })
                    hh, hv, affine, crs, _ = jw.read_gcov(path)
                    np.testing.assert_array_equal(hh, np.full((2, 3), 0.25))
                    np.testing.assert_array_equal(hv, np.full((2, 3), 0.125))
                    self.assertEqual(affine, rasterio.Affine(dx, 0, 500000 - dx / 2,
                                                           0, dy, 9200000 - dy / 2))
                    self.assertEqual(crs.to_epsg(), 32748)

            for name, value, error in invalid_cases:
                with self.subTest(name=name, value=value):
                    write_product(path, {**metadata, name: value}, external=True)
                    with patch.object(jw, 'from_origin') as from_origin:
                        with self.assertRaisesRegex(ValueError, error):
                            jw.read_gcov(path)
                        from_origin.assert_not_called()

    def test_cli_rejects_nonfinite_parameters_before_loading_inputs(self):
        for option in ('--target-db', '--water-db', '--cage-area', '--density-sigma'):
            for value in ('nan', 'inf', '-inf'):
                with self.subTest(option=option, value=value):
                    stderr = StringIO()
                    argv = ['jalawatch', '--demo', f'{option}={value}']
                    with patch.object(sys, 'argv', argv), redirect_stderr(stderr):
                        with patch.object(jw, 'load_geometry', side_effect=AssertionError('input loaded')):
                            with self.assertRaises(SystemExit) as error:
                                jw.main()
                    self.assertEqual(error.exception.code, 2)
                    self.assertIn(f'{option}: expected a finite number', stderr.getvalue())

    def test_publisher_rejects_empty_zones_before_touching_outputs(self):
        polygon = box(107, -7, 107.01, -6.99)
        zones = {'type': 'FeatureCollection', 'features': []}
        snapshots = [('2026-10-14', [], np.ones((1, 1), dtype=bool),
                      jw.from_origin(500000, 9200000, 10, 10), jw.CRS.from_epsg(32748))]
        args = SimpleNamespace(demo=False, density_sigma=1)

        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / 'published'
            with self.assertRaisesRegex(ValueError, 'Zone FeatureCollection must contain at least one feature'):
                jw.publish(snapshots, polygon, zones, out, args)
            self.assertFalse(out.exists())

            out.mkdir()
            counts = out / 'counts.csv'
            counts.write_bytes(b'previous counts')
            with self.assertRaises(ValueError):
                jw.publish(snapshots, polygon, zones, out, args)
            self.assertEqual(list(out.iterdir()), [counts])
            self.assertEqual(counts.read_bytes(), b'previous counts')

    def test_publisher_rejects_invalid_zone_area_before_touching_outputs(self):
        polygon = box(107, -7, 107.01, -6.99)
        geometry = mapping(polygon)
        props = {'id': 'valid', 'name': 'Valid', 'limit': 10, 'area_ha': 12.5}
        crs = jw.CRS.from_epsg(32748)
        snapshots = [('2026-10-14', [], np.ones((1, 1), dtype=bool),
                      jw.from_origin(500000, 9200000, 10, 10), crs)]
        args = SimpleNamespace(demo=False, density_sigma=1)

        for area in (0, -1, 'unknown', '12.5', None, True, np.nan, np.inf, -np.inf):
            with self.subTest(area=area), tempfile.TemporaryDirectory() as tmp:
                zones = {'features': [
                    {'geometry': geometry, 'properties': props},
                    {'geometry': geometry, 'properties': {**props, 'id': 'bad', 'area_ha': area}},
                ]}
                out = Path(tmp) / 'published'
                with self.assertRaisesRegex(ValueError, r"Zone .*'bad'.*area_ha.*finite positive number"):
                    jw.publish(snapshots, polygon, zones, out, args)
                self.assertFalse(out.exists())

                out.mkdir()
                summary = out / 'summary.json'
                summary.write_bytes(b'previous summary')
                with self.assertRaises(ValueError):
                    jw.publish(snapshots, polygon, zones, out, args)
                self.assertEqual(list(out.iterdir()), [summary])
                self.assertEqual(summary.read_bytes(), b'previous summary')

    def test_publisher_rejects_invalid_zone_limits_before_touching_outputs(self):
        polygon = box(107, -7, 107.01, -6.99)
        geometry = mapping(polygon)
        props = {'id': 'valid', 'name': 'Valid', 'limit': 10, 'area_ha': 12.5}
        snapshots = [('2026-10-14', [], np.ones((1, 1), dtype=bool),
                      jw.from_origin(500000, 9200000, 10, 10), jw.CRS.from_epsg(32748))]
        args = SimpleNamespace(demo=False, density_sigma=1)

        for limit in (-1, np.nan, np.inf, -np.inf, 'unknown', '10', None, True, 10**309):
            with self.subTest(limit=limit), tempfile.TemporaryDirectory() as tmp:
                zones = {'features': [
                    {'geometry': geometry, 'properties': props},
                    {'geometry': geometry, 'properties': {**props, 'id': 'bad', 'limit': limit}},
                ]}
                out = Path(tmp) / 'published'
                with self.assertRaisesRegex(ValueError, r"Zone 2 .*'bad'.*limit.*finite nonnegative number"):
                    jw.publish(snapshots, polygon, zones, out, args)
                self.assertFalse(out.exists())

                out.mkdir()
                summary = out / 'summary.json'
                summary.write_bytes(b'previous summary')
                with self.assertRaises(ValueError):
                    jw.publish(snapshots, polygon, zones, out, args)
                self.assertEqual(list(out.iterdir()), [summary])
                self.assertEqual(summary.read_bytes(), b'previous summary')

    def test_publisher_preserves_valid_zone_limits_and_status(self):
        polygon = box(107, -7, 107.01, -6.99)
        water = np.ones((1, 1), dtype=bool)
        affine = jw.from_origin(500000, 9200000, 10, 10)
        crs = jw.CRS.from_epsg(32748)
        records = [{'geometry': polygon, 'count': 1, 'area_m2': 100}]
        snapshots = [('2026-10-14', [], water, affine, crs),
                     ('2026-10-16', records, water, affine, crs)]
        args = SimpleNamespace(demo=False, density_sigma=1)

        for limit, expected in ((0, 'Over limit'), (0.0, 'Over limit'),
                                (1, 'Watch'), (1.125, 'Watch'), (2, 'Safe')):
            with self.subTest(limit=limit), tempfile.TemporaryDirectory() as tmp:
                zones = {'features': [{'geometry': mapping(polygon), 'properties': {
                    'id': 'zone', 'name': 'Zone', 'limit': limit, 'area_ha': 1}}]}
                out = Path(tmp)
                jw.publish(snapshots, polygon, zones, out, args)
                summary = json.loads((out / 'summary.json').read_text(encoding='utf-8'))
                empty, occupied = (snapshot['zones'][0] for snapshot in summary['snapshots'])
                self.assertEqual(empty['status'], 'Safe')
                self.assertEqual(occupied['status'], expected)
                self.assertEqual(occupied['limit'], limit)
                self.assertIs(type(occupied['limit']), type(limit))

    def test_publisher_validates_zone_ids_before_touching_outputs(self):
        polygon = box(107, -7, 107.01, -6.99)
        snapshots = [('2026-10-14', [], np.ones((1, 1), dtype=bool),
                      jw.from_origin(500000, 9200000, 10, 10), jw.CRS.from_epsg(32748))]
        args = SimpleNamespace(demo=False, density_sigma=1)

        for ids in [('north', 'north'), (1, 1), (1, '1'), (1.0, '1'),
                    (1.0, '1.0'), (1e-7, '1e-7'), (10**20, str(10**20)),
                    (2**53, 2**53 + 1), (1, '01', 1.5, 'north')]:
            with self.subTest(ids=ids), tempfile.TemporaryDirectory() as tmp:
                zones = {'features': [
                    {'geometry': mapping(polygon), 'properties': {
                        'id': zone_id, 'name': f'Zone {index}', 'limit': 10, 'area_ha': 12.5}}
                    for index, zone_id in enumerate(ids, start=1)
                ]}
                out = Path(tmp) / 'published'
                if len(ids) > 2:
                    jw.publish(snapshots, polygon, zones, out, args)
                    summary = json.loads((out / 'summary.json').read_text())
                    self.assertEqual([z['id'] for z in summary['snapshots'][0]['zones']], list(ids))
                    exported = json.loads((out / 'zones.geojson').read_text())
                    self.assertEqual([z['properties']['id'] for z in exported['features']], list(ids))
                    continue

                with self.assertRaisesRegex(ValueError, r"Zone 2 .*duplicates zone 1"):
                    jw.publish(snapshots, polygon, zones, out, args)
                self.assertFalse(out.exists())

                out.mkdir()
                summary = out / 'summary.json'
                summary.write_bytes(b'previous summary')
                with self.assertRaises(ValueError):
                    jw.publish(snapshots, polygon, zones, out, args)
                self.assertEqual(list(out.iterdir()), [summary])
                self.assertEqual(summary.read_bytes(), b'previous summary')

    def test_publisher_keeps_block_with_centroid_in_zone_hole(self):
        ring = box(107, -7, 107.01, -6.99).difference(box(107.002, -6.998, 107.008, -6.992))
        zones = {'features': [{'geometry': mapping(ring), 'properties': {
            'id': 'ring', 'name': 'Ring', 'limit': 10, 'area_ha': 12.5}}]}
        crs = jw.CRS.from_epsg(32748)
        projected = jw.transform_geometry(Transformer.from_crs(4326, crs, always_xy=True).transform, ring)
        affine = jw.from_bounds(*projected.bounds, 100, 100)
        water = jw.geometry_mask([mapping(projected)], (100, 100), affine, invert=True)
        records = [{'geometry': ring, 'count': 3, 'area_m2': 300}]
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp)
            jw.publish([('2026-10-14', records, water, affine, crs)], ring, zones, out,
                       SimpleNamespace(demo=False, density_sigma=1))
            summary = json.loads((out/'summary.json').read_text())
            self.assertEqual(summary['snapshots'][0]['total'], 3)
            self.assertEqual(summary['snapshots'][0]['zones'][0]['density'], 0.2)
            features = json.loads((out/'cages.geojson').read_text())['features']
            point, = [shape(f['geometry']) for f in features if f['properties']['kind'] == 'point']
            self.assertTrue(ring.contains(point))
            with rasterio.open(out/'density-2026-10-14.tif') as src:
                self.assertGreater(src.read(1, masked=True).max(), 0)

    def test_hdf5_detection_and_outputs(self):
        reservoir=jw.load_geometry(jw.ROOT/'backend/reservoir.geojson')
        polygon=jw.transform_geometry(Transformer.from_crs(4326,32748,always_xy=True).transform,reservoir)
        xmin,ymin,xmax,ymax=polygon.bounds
        x=np.linspace(xmin+15,xmax-15,300);y=np.linspace(ymax-15,ymin+15,400)
        hh=np.full((400,300),10**(-23/10),dtype='float32');hv=np.full_like(hh,10**(-29/10))
        for cx,cy in [(80,120),(150,230),(190,300)]:
            if polygon.covers(shape({'type':'Point','coordinates':[x[cx],y[cy]]})):
                hh[cy-3:cy+4,cx-3:cx+4]=10**(-5/10)
        with tempfile.TemporaryDirectory() as tmp:
            raw=Path(tmp)/'raw';raw.mkdir();out=Path(tmp)/'out'
            with h5py.File(raw/'NISAR_20261014.h5','w') as f:
                g=f.create_group('/science/LSAR/GCOV/grids/frequencyA')
                for name,v in [('HHHH',hh),('HVHV',hv),('xCoordinates',x),('yCoordinates',y),('xCoordinateSpacing',x[1]-x[0]),('yCoordinateSpacing',y[1]-y[0]),('projection',32748)]:
                    g.create_dataset(name,data=v)
                f.create_dataset('/science/LSAR/identification/zeroDopplerStartTime',data=b'2026-10-14T00:00:00')
            (raw/'notes.h5').mkdir()
            later = raw/'NISAR_20261013.H5'
            shutil.copyfile(raw/'NISAR_20261014.h5', later)
            with h5py.File(later, 'r+') as product:
                product['/science/LSAR/identification/zeroDopplerStartTime'][()] = b'2026-10-16T00:00:00'
            command = [sys.executable, str(jw.ROOT/'backend/jalawatch.py'),
                       '--raw', str(raw), '--output', str(out)]
            result = subprocess.run(command, capture_output=True, text=True, encoding='ascii',
                                    env={**os.environ, 'PYTHONIOENCODING': 'ascii'})
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn('2 date(s)', result.stdout)
            summary=json.loads((out/'summary.json').read_text());snap=summary['snapshots'][0]
            self.assertEqual([entry['date'] for entry in summary['snapshots']], ['2026-10-14', '2026-10-16'])
            self.assertEqual(summary['density'], 'density-2026-10-16')
            with (out/'counts.csv').open() as csv_file:
                rows=list(csv.DictReader(csv_file))
            dates = [row['date'] for row in rows]
            self.assertEqual(dates, sorted(dates))
            self.assertEqual(set(dates), {'2026-10-14', '2026-10-16'})
            rows = [row for row in rows if row['date'] == snap['date']]
            self.assertFalse(summary['synthetic']);self.assertGreater(snap['total'],0)
            self.assertEqual(sum(int(r['count']) for r in rows),snap['total'])
            features=json.loads((out/'cages.geojson').read_text())['features']
            points=[f for f in features if f['properties']['kind']=='point' and f['properties']['date'] == snap['date']]
            self.assertEqual(sum(f['properties']['count'] for f in points),snap['total'])
            self.assertTrue(all(reservoir.covers(shape(f['geometry'])) for f in points))
            with rasterio.open(out/'density-2026-10-14.tif') as src:
                self.assertEqual(src.crs.to_epsg(),32748)
                self.assertGreater(float(src.read(1,masked=True).max()),0)
                self.assertIn('validation',src.tags()['note'])

            exported = {path: (path.read_bytes(), path.stat().st_mtime_ns)
                        for path in out.iterdir()}
            with h5py.File(later, 'r+') as product:
                product['/science/LSAR/identification/zeroDopplerStartTime'][()] = b'2026-10-14T12:00:00'

            duplicate = subprocess.run(command, capture_output=True, text=True)

            self.assertEqual(duplicate.returncode, 2, duplicate.stderr)
            self.assertIn('Duplicate acquisition dates', duplicate.stderr)
            self.assertEqual(set(out.iterdir()), set(exported))
            for path, (contents, modified_at) in exported.items():
                with self.subTest(export=path.name):
                    self.assertEqual(path.read_bytes(), contents)
                    self.assertEqual(path.stat().st_mtime_ns, modified_at)

if __name__=='__main__':unittest.main()
