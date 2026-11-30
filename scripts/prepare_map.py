"""Prepare the bundled map from Natural Earth 5.1.1 ne_10m_admin_0_countries.geojson."""
import json
import math
import sys
from pathlib import Path


def simplify(points, tolerance):
    start, end = points[0], points[-1]
    dx, dy = end[0] - start[0], end[1] - start[1]
    length = dx * dx + dy * dy
    farthest, split = 0, 0
    for i, (x, y) in enumerate(points[1:-1], 1):
        t = max(0, min(1, ((x-start[0])*dx + (y-start[1])*dy)/length)) if length else 0
        distance = math.hypot(x - start[0] - t*dx, y - start[1] - t*dy)
        if distance > farthest:
            farthest, split = distance, i
    if farthest <= tolerance:
        return [start, end]
    return simplify(points[:split+1], tolerance)[:-1] + simplify(points[split:], tolerance)


def ring(points):
    width = max(x for x, y in points) - min(x for x, y in points)
    height = max(y for x, y in points) - min(y for x, y in points)
    result = simplify(points, min(0.022, max(width, height)/100))
    return [[round(x, 5), round(y, 5)] for x, y in (result if len(result) >= 4 else points)]


features = []
for item in json.loads(Path(sys.argv[1]).read_text(encoding="utf8"))["features"]:
    p, geometry = item["properties"], item["geometry"]
    polygons = geometry["coordinates"] if geometry["type"] == "MultiPolygon" else [geometry["coordinates"]]
    features.append(dict(type="Feature", properties=dict(
        id=p["ADM0_A3"], name=p["NAME_ZH"] or p["NAME_EN"], english=p["NAME_EN"],
        region=p["CONTINENT"], label=[p["LABEL_Y"], p["LABEL_X"]], rank=p["LABELRANK"]),
        geometry=dict(type="MultiPolygon", coordinates=[[ring(r) for r in polygon] for polygon in polygons])))
assert len({f["properties"]["id"] for f in features}) == len(features)
Path("public/data/world.json").write_text(json.dumps(dict(type="FeatureCollection", features=features),
    ensure_ascii=False, separators=(",", ":")), encoding="utf8")
