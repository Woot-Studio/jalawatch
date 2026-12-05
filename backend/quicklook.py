"""Cut a Jatiluhur window from a NISAR GCOV .h5, print dB percentiles, save quick-look PNGs and artifacts/window.npz."""
import argparse
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("granule_path", help="Path to a NISAR GCOV .h5 granule")
    granule_path = parser.parse_args().granule_path

    import h5py
    import matplotlib
    import numpy as np
    from pyproj import Transformer

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    with h5py.File(granule_path) as f:
        g = f["/science/LSAR/GCOV/grids/frequencyA"]
        x = g["xCoordinates"][:]; y = g["yCoordinates"][:]
        epsg = int(g["projection"][()])
        t = Transformer.from_crs(4326, epsg, always_xy=True).transform
        xs, ys = zip(*[t(lon, lat) for lon in (107.24, 107.44) for lat in (-6.68, -6.45)])
        c0, c1 = np.searchsorted(x, min(xs)), np.searchsorted(x, max(xs))
        r = np.where((y >= min(ys)) & (y <= max(ys)))[0]
        if c0 >= c1 or not r.size:
            raise SystemExit(f"No pixels in the Jatiluhur window: {granule_path}")
        r0, r1 = r.min(), r.max()+1
        hh_dataset, hv_dataset = g["HHHH"], g["HVHV"]
        hh = hh_dataset[r0:r1, c0:c1]
        hv = hv_dataset[r0:r1, c0:c1]
        hh = np.where(hh == hh_dataset.attrs.get("_FillValue", -9999), np.nan, hh)
        hv = np.where(hv == hv_dataset.attrs.get("_FillValue", -9999), np.nan, hv)
        print("epsg", epsg, "spacing", x[1]-x[0], y[1]-y[0], "window", hh.shape)
        print("x0", x[c0], "y0", y[r0])
    bands = (("HH", hh), ("HV", hv))
    for name, a in bands:
        if not np.any(np.isfinite(a) & (a > 0)):
            raise SystemExit(f"No finite positive {name} samples in the Jatiluhur window: {granule_path}")
    artifacts = Path("artifacts")
    artifacts.mkdir(exist_ok=True)
    for name, a in bands:
        a = np.where(np.isfinite(a) & (a > 0), a, np.nan)
        d = 10 * np.log10(a)
        print(name, "pct 1/5/25/50/75/95/99:", np.round(np.nanpercentile(d, [1,5,25,50,75,95,99]), 1))
        plt.figure(figsize=(8, 9)); plt.imshow(d, cmap="gray", vmin=np.nanpercentile(d, 2), vmax=np.nanpercentile(d, 98)); plt.colorbar(); plt.title(name+" backscatter (dB)")
        plt.savefig(artifacts / f"quicklook_{name}.png", dpi=90); plt.close()
    np.savez_compressed(artifacts / "window.npz", hh=hh, hv=hv, x=x[c0:c1], y=y[r0:r1], epsg=epsg)


if __name__ == "__main__":
    main()
