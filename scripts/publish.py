"""Stream only the web app and tracked media to the restricted SSH publisher."""
import argparse
from pathlib import Path
import re
import subprocess
import tarfile
import tempfile

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("host", help="SSH destination for the site publisher")
args = parser.parse_args()
if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_.@-]+", args.host):
    parser.error("Expected a configured SSH destination")


def git(*args):
    return subprocess.check_output(["git", *args], cwd=root, text=True).strip()


if git("status", "--porcelain"):
    raise SystemExit("Commit local changes before publishing.")
revision = git("rev-parse", "HEAD")
if git("rev-parse", "origin/main") != revision:
    raise SystemExit("Publish the version pushed to origin/main.")
subprocess.run(["node", "build.mjs"], cwd=root, check=True)
assets = git("ls-files", "dist/media").splitlines()
with tempfile.TemporaryFile() as payload:
    with tarfile.open(mode="w:gz", fileobj=payload, compresslevel=5) as out:
        out.add(root / "server.mjs", arcname="server.mjs")
        for name in ["dist/index.html", "dist/app.js", "dist/style.css", *assets]:
            out.add(root / name, arcname=name.removeprefix("dist/"), recursive=False)
    print(f"Sending {revision[:10]} ({payload.tell()/1e6:.1f} MB)", flush=True)
    payload.seek(0)
    subprocess.run(["ssh", "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes",
                    "-o", "ServerAliveInterval=20", args.host, "publish", revision],
                   stdin=payload, check=True)
