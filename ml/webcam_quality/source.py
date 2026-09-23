"""Manifest and download helpers for the cited public RGB exercise dataset.

The source names files ``subject_exercise_status_take.mp4``. Labels are derived
from the published ``Complete`` / ``Incomplete`` folder hierarchy, never
guessed from the filename's status code.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import tempfile
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "mendeley-upper-limb-rgb-2026"
SOURCE_URL = "https://data.mendeley.com/public-api/datasets/49h9dcwx5v"
DATASET_URL = "https://data.mendeley.com/datasets/49h9dcwx5v/1"
DOI = "10.17632/49h9dcwx5v.1"
FILENAME = re.compile(
    r"^(?P<subject>\d+)_(?P<exercise>\d+)_(?P<status>\d+)_(?P<take>\d+)\.mp4$",
    re.IGNORECASE,
)


def _get(url: str) -> tuple[bytes, dict[str, str]]:
    request = urllib.request.Request(
        url, headers={"User-Agent": "RehabBridge-research/1.0"}
    )
    with urllib.request.urlopen(request, timeout=60) as response:  # nosec B310: fixed HTTPS source
        return response.read(), dict(response.headers.items())


def _ancestors(folder_id: str, folders: dict[str, dict]) -> list[dict]:
    path = []
    while folder_id:
        folder = folders[folder_id]
        path.append(folder)
        folder_id = folder.get("parent_id")
    return path


def fetch_manifest() -> dict:
    """Follow every public leaf folder, avoiding the paginated flat endpoint."""
    body, _ = _get(f"{SOURCE_URL}/folders/1")
    folder_rows = json.loads(body)
    if not isinstance(folder_rows, list):
        raise TypeError("The dataset host did not return a folder list")
    folders = {row["id"]: row for row in folder_rows}
    parent_ids = {row["parent_id"] for row in folder_rows if row.get("parent_id")}
    leaf_ids = sorted(set(folders) - parent_ids)
    records = []
    for folder_id in leaf_ids:
        names = [row["name"] for row in _ancestors(folder_id, folders)]
        label_name = next(
            (name for name in names if name in {"Complete", "Incomplete"}), None
        )
        exercise_name = next(
            (name for name in names if re.match(r"^[1-4]_", name)), None
        )
        if not label_name:
            continue
        if not exercise_name:
            raise ValueError(f"Missing exercise hierarchy for folder {folder_id}")
        files, _ = _get(f"{SOURCE_URL}/files?folder_id={folder_id}&version=1")
        for item in json.loads(files):
            match = FILENAME.match(item.get("filename", ""))
            if not match:
                continue
            details = item.get("content_details") or {}
            record = {
                "filename": item["filename"],
                "file_id": item["id"],
                "subject": int(match["subject"]),
                "exercise": int(match["exercise"]),
                "exercise_name": exercise_name,
                "status_code": match["status"],
                "take": int(match["take"]),
                "label": 1 if label_name == "Complete" else 0,
                "label_name": label_name.lower(),
                "bytes": int(details.get("size", 0)),
                "sha256": details.get("sha256_hash"),
                "download_url": details.get("download_url"),
            }
            if int(exercise_name.split("_", 1)[0]) != record["exercise"]:
                raise ValueError(
                    f"Filename/folder exercise mismatch for {record['filename']}"
                )
            records.append(record)
    observed = {row["status_code"] for row in records}
    if not records or any(row["label"] not in {0, 1} for row in records):
        raise ValueError("Source folder hierarchy did not provide valid binary labels")
    return {
        "schema": "rehabbridge-mendeley-rgb-manifest-v1",
        "retrieved_at": datetime.now(UTC).isoformat(),
        "source": {"dataset_url": DATASET_URL, "doi": DOI, "license": "CC BY 4.0"},
        "listing_method": "public-folder-tree-v1",
        "listed_file_count": len(records),
        "declared_total_file_count": len(records),
        "complete_listing": True,
        "status_codes_observed": sorted(observed),
        "label_source": "published-folder-hierarchy",
        "files": records,
    }


def parse_status_mapping(values: list[str]) -> dict[str, int]:
    """Parse ``00=complete`` mappings; no source-specific defaults are assumed."""
    labels = {"complete": 1, "incomplete": 0}
    result: dict[str, int] = {}
    for value in values:
        try:
            code, label = value.split("=", 1)
            mapped = labels[label.strip().lower()]
        except (ValueError, KeyError) as error:
            raise ValueError("Use --status-label CODE=complete|incomplete") from error
        if not re.fullmatch(r"\d+", code.strip()) or code.strip() in result:
            raise ValueError("Status codes must be unique numeric strings")
        result[code.strip()] = mapped
    return result


def annotate_labels(manifest: dict, mapping: dict[str, int]) -> dict:
    observed = set(manifest["status_codes_observed"])
    if set(mapping) != observed:
        raise ValueError(
            f"Mapping must cover exactly observed status codes: {sorted(observed)}; got {sorted(mapping)}"
        )
    output = json.loads(json.dumps(manifest))
    output["label_mapping"] = mapping
    for record in output["files"]:
        record["label"] = mapping[record["status_code"]]
    return output


def write_manifest(path: Path, manifest: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as file:
        for block in iter(lambda: file.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def local_path(record: dict, directory: Path) -> Path:
    """Use the source file ID because ten published basenames collide."""
    return directory / f"{record['file_id']}--{record['filename']}"


def _download_one(record: dict, directory: Path) -> Path:
    target = local_path(record, directory)
    if target.exists() and sha256(target) == record["sha256"]:
        return target
    # Upgrade an earlier local run that used only filename before collision
    # detection. A hash match proves that this move preserves the exact source.
    legacy = directory / record["filename"]
    if legacy.exists() and sha256(legacy) == record["sha256"]:
        legacy.replace(target)
        return target
    if not record.get("download_url") or not record.get("sha256"):
        raise ValueError(f"Missing verified download metadata for {record['filename']}")
    with tempfile.NamedTemporaryFile(dir=directory, delete=False) as temp:
        temp_path = Path(temp.name)
        request = urllib.request.Request(
            record["download_url"],
            headers={
                "User-Agent": "RehabBridge-research/1.0",
                "Accept": "video/mp4,application/octet-stream;q=0.9,*/*;q=0.1",
            },
        )
        with urllib.request.urlopen(request, timeout=300) as source:  # nosec B310
            shutil.copyfileobj(source, temp)
    try:
        if sha256(temp_path) != record["sha256"]:
            raise ValueError(f"Checksum mismatch for {record['filename']}")
        temp_path.replace(target)
        return target
    finally:
        temp_path.unlink(missing_ok=True)


def download(
    manifest: dict,
    directory: Path,
    max_files: int | None = None,
    workers: int = 6,
) -> list[Path]:
    """Download verified videos only after the manifest has explicit labels."""
    if not manifest.get("complete_listing"):
        raise ValueError(
            "Refusing to download for training: manifest listing is incomplete"
        )
    if any(row.get("label") not in {0, 1} for row in manifest["files"]):
        raise ValueError("Refusing to download: source folder labels are missing")
    if not 1 <= workers <= 8:
        raise ValueError("workers must be between 1 and 8")
    directory.mkdir(parents=True, exist_ok=True)
    records = [
        record
        for record in manifest["files"]
        if not local_path(record, directory).exists()
        or sha256(local_path(record, directory)) != record["sha256"]
    ]
    if max_files is not None:
        records = records[:max_files]
    with ThreadPoolExecutor(max_workers=workers) as pool:
        return list(pool.map(lambda record: _download_one(record, directory), records))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=DATA / "source-manifest.json")
    parser.add_argument("--download", action="store_true")
    parser.add_argument("--max-files", type=int, default=None)
    parser.add_argument("--workers", type=int, default=6)
    args = parser.parse_args()
    manifest = fetch_manifest()
    write_manifest(args.output, manifest)
    print(
        json.dumps(
            {
                key: manifest[key]
                for key in (
                    "listed_file_count",
                    "declared_total_file_count",
                    "complete_listing",
                    "status_codes_observed",
                    "label_source",
                )
            },
            ensure_ascii=False,
        )
    )
    if args.download:
        downloaded = download(
            manifest, args.output.parent / "videos", args.max_files, args.workers
        )
        print(json.dumps({"downloaded": len(downloaded)}))


if __name__ == "__main__":
    main()
