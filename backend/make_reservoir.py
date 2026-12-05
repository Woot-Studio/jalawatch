"""Derive the Jatiluhur reservoir outline and five illustrative zones from the NISAR HH window.

Reads artifacts/window.npz (written by quicklook.py), keeps HH < -13 dB water, takes the
largest connected component, and writes backend/reservoir_nisar.geojson and
backend/zones_nisar.geojson.
"""
import numpy as np, json
from scipy import ndimage
from rasterio.features import shapes
from rasterio.transform import from_origin
from shapely.geometry import shape, mapping, box
from shapely.ops import unary_union
import shapely
from pyproj import Transformer


def largest_component(mask, stage):
    labels, count = ndimage.label(mask)
    if count == 0:
        raise SystemExit(f"Cannot derive reservoir from artifacts/window.npz: no water components remain after {stage}.")
    sizes = ndimage.sum(mask, labels, range(1, count + 1))
    return labels == (1 + int(np.argmax(sizes)))


d = np.load("artifacts/window.npz"); hh, x, y, epsg = d["hh"], d["x"], d["y"], int(d["epsg"])
hhdb = np.nan_to_num(10*np.log10(np.where(hh > 0, hh, np.nan)), nan=0)
sm = ndimage.median_filter(hhdb, size=9)
water = sm < -13
lab, n = ndimage.label(water); sizes = ndimage.sum(water, lab, range(1, n+1))
large_labels = 1 + np.where(sizes > 20000)[0]
if large_labels.size == 0:
    raise SystemExit("Cannot derive reservoir from artifacts/window.npz: no water components larger than 20000 pixels.")
big = np.isin(lab, large_labels)
res = ndimage.binary_fill_holes(ndimage.binary_closing(big, structure=np.ones((3,3)), iterations=25))
res = largest_component(res, "closing")
# drop thin river channel (opening) and shoreline edge (erode 6 px = 60 m)
res = ndimage.binary_opening(res, structure=np.ones((3,3)), iterations=8)
res = largest_component(res, "opening")
res = ndimage.binary_erosion(res, structure=np.ones((3,3)), iterations=6)
if not res.any():
    raise SystemExit("Cannot derive reservoir from artifacts/window.npz: no water pixels remain after erosion.")
print("reservoir km2", round(res.sum()*100/1e6, 1))
aff = from_origin(float(x[0])-5, float(y[0])+5, 10, 10)
poly = unary_union([shape(g) for g, v in shapes(res.astype("uint8"), mask=res, transform=aff) if v == 1]).simplify(20)
back = Transformer.from_crs(epsg, 4326, always_xy=True).transform
p = shapely.ops.transform(back, poly)
json.dump({"type": "Feature", "properties": {"label": "Outline from NISAR data 2026-11-06", "note": "Derived automatically from a radar water mask, needs validation"}, "geometry": mapping(p)}, open("backend/reservoir_nisar.geojson", "w", encoding="utf-8"))
old = json.load(open("backend/zones.geojson", encoding="utf-8"))["features"]
minx, miny, maxx, maxy = p.bounds; w = (maxx-minx)/5; feats = []
for i in range(5):
    z = p.intersection(box(minx+i*w, miny-0.01, minx+(i+1)*w, maxy+0.01))
    props = dict(old[i]["properties"]) if i < len(old) else {"limit": 3000}
    props.update({"id": f"Z-0{i+1}", "name": f"Zone {i+1} ({['West','West-Central','Central','East-Central','East'][i]})", "area_ha": round(shapely.ops.transform(Transformer.from_crs(4326, epsg, always_xy=True).transform, z).area/1e4, 1), "note": "Illustrative zoning (longitude bands), not official PJT II zones; sample capacity limits"})
    feats.append({"type": "Feature", "properties": props, "geometry": mapping(z)})
json.dump({"type": "FeatureCollection", "features": feats}, open("backend/zones_nisar.geojson", "w", encoding="utf-8"))
print([ (f["properties"]["id"], f["properties"]["area_ha"], f["properties"].get("limit")) for f in feats])
