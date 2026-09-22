"""Local child process; Electron supplies private paths and a per-launch access token."""

import json
import os
import socket
from pathlib import Path

import uvicorn

from app.desktop_api import create_desktop_app

if __name__ == "__main__":
    os.umask(0o077)
    app = create_desktop_app(
        Path(os.environ["REHAB_DATA_DIR"]),
        os.environ["REHAB_DESKTOP_TOKEN"],
        Path(os.environ["REHAB_RENDERER_DIR"]),
    )
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.bind(("127.0.0.1", 0))
    print(json.dumps({"port": sock.getsockname()[1]}), flush=True)
    config = uvicorn.Config(app, log_level="warning", access_log=False)
    uvicorn.Server(config).run(sockets=[sock])
