"""Expand only the two reviewed Sand3D datasets, never arbitrary user programs."""
import hashlib
import json
from pathlib import Path
import random
import sys

root = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(root / "sand3d-live"))
import sand3d
import numpy

for path, digest in [
    ("sand3d-live/data/programs.json", "390a6e668ff34c63971ae2ecc187fa860de4bdfa864dd931cae7ef2a93f99513"),
    ("sand3d-world/data/world.json", "30083de772c41426b147644d01a57bf6383237b30cc26b6964c0e08ed394c0c7"),
]:
    data = (root / path).read_bytes()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError("Review changed Sand3D programs before updating checksums")
    for item in json.loads(data)["items"]:
        random.seed(1)
        numpy.random.seed(1)
        print(sand3d.run(item["program"], item["entry"], item.get("lod", 1)), flush=True)
