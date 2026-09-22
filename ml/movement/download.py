"""Download only the CC BY 4.0 skeleton archive, with pinned integrity checks."""

import hashlib
import json
import shutil
import ssl
import urllib.request
from pathlib import Path

import certifi

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "intellirehabds"
RECORD_URL = "https://zenodo.org/api/records/4610859"
ARCHIVE_MD5 = "c243bcdbd1492e4928032e158accdd29"
ARCHIVE_SIZE = 198985485


def checksum(path: Path, algorithm: str = "sha256") -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, algorithm).hexdigest()


def fetch(url: str):
    request = urllib.request.Request(
        url, headers={"User-Agent": "RehabBridge-research/0.1"}
    )
    return urllib.request.urlopen(
        request, context=ssl.create_default_context(cafile=certifi.where()), timeout=120
    )


def main():
    DATA.mkdir(parents=True, exist_ok=True)
    with fetch(RECORD_URL) as response:
        record = json.load(response)
    if record["metadata"]["license"]["id"] != "cc-by-4.0":
        raise ValueError("Dataset license changed; review before downloading")
    (DATA / "zenodo-record.json").write_text(json.dumps(record, indent=2))
    for name, expected_md5, expected_size in [
        ("SkeletonData.zip", ARCHIVE_MD5, ARCHIVE_SIZE),
        ("readme.txt", "655525729cd70a00ae5b6863e98141d3", 1974),
    ]:
        metadata = next(item for item in record["files"] if item["key"] == name)
        if (
            metadata["checksum"] != f"md5:{expected_md5}"
            or metadata["size"] != expected_size
        ):
            raise ValueError("Dataset version/checksum changed")
        target = DATA / name
        if target.exists() and checksum(target, "md5") == expected_md5:
            print(f"Already verified: {name}", flush=True)
            continue
        if shutil.disk_usage(DATA).free < expected_size + 1_000_000_000:
            raise OSError("Keep at least 1 GB free after download")
        temporary = target.with_suffix(target.suffix + ".part")
        try:
            print(f"Downloading {name} ({expected_size / 1e6:.1f} MB)", flush=True)
            with (
                fetch(metadata["links"]["self"]) as response,
                temporary.open("wb") as stream,
            ):
                total = 0
                while chunk := response.read(1024 * 1024):
                    total += len(chunk)
                    if total > expected_size:
                        raise ValueError("Unexpected download size")
                    stream.write(chunk)
            if total != expected_size or checksum(temporary, "md5") != expected_md5:
                raise ValueError("Download integrity check failed")
            temporary.replace(target)
        finally:
            temporary.unlink(missing_ok=True)
        print(f"Verified {name}: SHA256 {checksum(target)}", flush=True)
    # Read simplified entries directly from ZIP during training: no duplicate extraction.


if __name__ == "__main__":
    main()
