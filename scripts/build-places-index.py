"""Builds apps/api/data/places.tsv.gz, the offline list of places to eat that the restaurant search adds
to what Geoapify and OpenStreetMap return. Source: Overture Maps "places" (public S3 bucket, no key).

    pip install pyarrow fsspec aiohttp requests
    python scripts/build-places-index.py 2026-12-16.0
"""

import gzip
import pathlib
import re
import sys

import fsspec
import pyarrow.compute as pc
import pyarrow.parquet as pq
import requests

# west, south, east, north of each covered area. Only the listed countries are kept inside it.
AREAS = {"catalonia": ((0.15, 40.50, 3.34, 42.87), {"ES", "AD"})}
CATEGORIES = {
    "restaurant", "casual_eatery", "fast_food_restaurant", "bar", "cafe", "coffee_shop", "brewery",
    "smoothie_juice_bar", "food_court", "food_truck_stand", "food_and_drink",
}
MIN_CONFIDENCE = 0.7
BUCKET = "https://overturemaps-us-west-2.s3.amazonaws.com"
OUTPUT = pathlib.Path(__file__).resolve().parent.parent / "apps/api/data/places.tsv.gz"


def clean(value):
    return re.sub(r"\s+", " ", value or "").strip()


def main(release):
    prefix = f"release/{release}/theme=places/type=place/"
    listing = requests.get(f"{BUCKET}/?list-type=2&prefix={prefix}", timeout=60).text
    keys = re.findall(r"<Key>([^<]+\.parquet)</Key>", listing)
    if not keys:
        sys.exit(f"No files for release {release}")
    fs = fsspec.filesystem("http", client_kwargs={"trust_env": True})
    rows = {}
    for (west, south, east, north), countries in AREAS.values():
        for key in keys:
            with fs.open(f"{BUCKET}/{key}", block_size=2**20) as file:
                parquet = pq.ParquetFile(file)
                meta = parquet.metadata
                columns = [meta.schema.column(i).path for i in range(meta.num_columns)]
                x_index, y_index = columns.index("bbox.xmin"), columns.index("bbox.ymin")
                for group in range(meta.num_row_groups):
                    x = meta.row_group(group).column(x_index).statistics
                    y = meta.row_group(group).column(y_index).statistics
                    if x.max < west or x.min > east or y.max < south or y.min > north:
                        continue
                    table = parquet.read_row_group(group, columns=[
                        "id", "names", "basic_category", "addresses", "websites", "confidence", "bbox", "operating_status",
                    ])
                    lon = pc.struct_field(table["bbox"], "xmin")
                    lat = pc.struct_field(table["bbox"], "ymin")
                    inside = pc.and_(
                        pc.and_(pc.greater_equal(lon, west), pc.less_equal(lon, east)),
                        pc.and_(pc.greater_equal(lat, south), pc.less_equal(lat, north)),
                    )
                    for row in table.filter(inside).to_pylist():
                        address = (row["addresses"] or [{}])[0]
                        name = clean((row["names"] or {}).get("primary"))
                        if (
                            not name
                            or row["basic_category"] not in CATEGORIES
                            or row["confidence"] < MIN_CONFIDENCE
                            or address.get("country") not in countries
                            or (row["operating_status"] or "open") != "open"
                        ):
                            continue
                        rows[row["id"]] = "\t".join([
                            row["id"], name, f"{row['bbox']['ymin']:.5f}", f"{row['bbox']['xmin']:.5f}",
                            clean(address.get("freeform")), clean(address.get("locality")),
                            clean((row["websites"] or [""])[0]),
                        ])
    OUTPUT.parent.mkdir(exist_ok=True)
    body = "".join(rows[place_id] + "\n" for place_id in sorted(rows))
    OUTPUT.write_bytes(gzip.compress(body.encode(), 9, mtime=0))
    print(f"{len(rows)} places, {OUTPUT.stat().st_size / 1e6:.1f} MB in {OUTPUT}")


if __name__ == "__main__":
    main(sys.argv[1])
