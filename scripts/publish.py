"""Send the app and local-only character assets to the site, never to Git."""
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
models = ["dist/media/cat.glb", "dist/media/touch.glb"]
for model in models:
    if not (root / model).is_file():
        raise SystemExit(f"Missing local {model}. The demo cannot replace the live character.")
assets = git("ls-files", "dist/media").splitlines()
if any(name.lower().endswith((".glb", ".gltf", ".blend", ".fbx")) or Path(name).name.startswith("afternoon-") for name in assets):
    raise SystemExit("Remove private model files from Git before deploying.")
assets = [name for name in assets if not Path(name).name.startswith("sesame-")]
assets.extend(f"dist/media/afternoon-{key}.webp" for key in ("front", "side", "rear", "overhead", "face", "hits"))
subprocess.run(["node", "build.mjs"], cwd=root, check=True)
with tempfile.TemporaryFile() as payload:
    with tarfile.open(mode="w:gz", fileobj=payload, compresslevel=5) as out:
        out.add(root / "server.mjs", arcname="server.mjs")
        for name in ["dist/index.html", "dist/app.js", "dist/style.css", *assets, *models]:
            out.add(root / name, arcname=name.removeprefix("dist/"), recursive=False)
    print(f"Sending {revision[:10]} ({payload.tell()/1e6:.1f} MB)", flush=True)
    payload.seek(0)
    subprocess.run(["ssh", "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes",
                    "-o", "ServerAliveInterval=20", args.host, "publish", revision],
                   stdin=payload, check=True)
