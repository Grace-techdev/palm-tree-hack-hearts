"""Load every CSV in the data folder and print each table's name and row count."""

from pathlib import Path

import pandas as pd

REPO_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = REPO_ROOT / "data"


def load_all() -> dict[str, pd.DataFrame]:
    """Return a dict of table name -> DataFrame for every CSV in data/."""
    return {path.stem: pd.read_csv(path, low_memory=False) for path in sorted(DATA_DIR.glob("*.csv"))}


if __name__ == "__main__":
    tables = load_all()
    for name, df in tables.items():
        print(f"{name}: {len(df):,} rows")
