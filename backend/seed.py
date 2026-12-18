import importlib
import os
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
db_path = Path(os.getenv("DATABASE_PATH", ROOT / "data" / "imdx.sqlite3"))
db_path.parent.mkdir(parents=True, exist_ok=True)
for suffix in ("", "-wal", "-shm"):
    candidate = Path(f"{db_path}{suffix}")
    if candidate.exists():
        candidate.unlink()

os.environ["DATABASE_PATH"] = str(db_path)
importlib.import_module("backend.app")
print(f"Seeded database at {db_path}")
