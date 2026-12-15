"""Stage isolated Windows and Mac test bundles without touching release/."""
from concurrent.futures import ThreadPoolExecutor
from importlib import util
from pathlib import Path
from tempfile import TemporaryDirectory
import argparse
import json
import os
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / ".build"
APP = BUILD / "app"


def load(platform):
    spec = util.spec_from_file_location(platform, ROOT / "scripts" / f"package-{platform}.py")
    module = util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--screenshot")
    args = parser.parse_args()
    if os.name != "nt" or BUILD.resolve() != BUILD or APP.resolve() != APP:
        raise SystemExit("Requires the staged Windows workspace")
    version = json.loads((APP / "package.json").read_text("utf8"))["version"]
    win, mac = load("win"), load("mac")
    mac.CACHE.mkdir(exist_ok=True)
    tool = mac.signing_tool(None)

    def check(target):
        # TemporaryDirectory owns only this invocation's newly allocated path.
        with TemporaryDirectory(dir=BUILD, prefix="package-test-") as tmp:
            folder = Path(tmp)
            if target == "win":
                dest = folder / "Universe"
                win.stage(dest, version)
                cmd = ["node", str(ROOT / "scripts/check-desktop-covers.mjs"), str(dest / "Universe.exe")]
                if args.screenshot:
                    cmd.append(args.screenshot)
                subprocess.run(cmd, cwd=ROOT, check=True)
                return
            runtime = BUILD / "runtime" / f"electron-v{mac.VERSION}-darwin-{target}.zip"
            mac.check_file(runtime, mac.ELECTRON[target])
            bundle, links, executables = mac.stage(runtime, folder, version)
            mac.sign_bundle(tool, bundle)
            archive = folder / "universe.zip"
            mac.make_zip(archive, bundle, links, executables, compression=zipfile.ZIP_STORED)
            mac.verify(archive, target, links, executables)
            print(f"macOS {target} {version} checked {len(executables)} signatures and {len(links)} symlinks", flush=True)

    with ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(check, ["win", "arm64", "x64"]))


if __name__ == "__main__":
    main()
