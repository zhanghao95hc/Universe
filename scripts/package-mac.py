"""Build macOS .app ZIPs from the staged desktop files, including on Windows.

Run npm run desktop:prepare first. The original Darwin Electron ZIPs are
cached in .build/runtime/. The ad-hoc signatures provide integrity only. Distribution
with a Developer ID and notarization is a separate macOS release process.
"""

import argparse
import hashlib
import json
import os
from pathlib import Path
import plistlib
import posixpath
import shutil
import stat
import struct
import subprocess
import tempfile
import zipfile


ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / ".build"
CACHE = BUILD / "mac"
APP = BUILD / "app"
ICON = ROOT / "desktop/icons/Universe.icns"
OUTPUT = ROOT / "release"
NAME = "Universe"
BUNDLE_ID = "com.zhanghao95hc.universe"
CAMERA = "开启手势控制时，Universe 会在本机识别手部动作。摄像头画面不会上传或保存。"
VERSION = "45.7.0"
# https://github.com/electron/electron/releases/download/v45.7.0/SHASUMS256.txt
ELECTRON = {
    "arm64": "6ccded869a1211225ae94258a0988429fe02aedbdafd979e09fb91c9445a01b3",
    "x64": "1c1610dd4f2176690ad8b89a4db62f1beef155c05db372bd5c5c4493f5bc3091",
}
TOOL = "apple-codesign-0.29.0-x86_64-pc-windows-msvc"
TOOL_URL = f"https://github.com/indygreg/apple-platform-rs/releases/download/apple-codesign/0.29.0/{TOOL}.zip"
TOOL_SHA256 = "54bb500e2da7a8de02fcae0f331d1cac6e6d7173b4281042ff9c528ba3159aaa"


def check(ok, message):
    if not ok:
        raise ValueError(message)


def check_file(path, digest):
    sha = hashlib.sha256()
    with path.open("rb") as src:
        for block in iter(lambda: src.read(1024 * 1024), b""):
            sha.update(block)
    check(sha.hexdigest() == digest, f"SHA-256 mismatch: {path}")


def signing_tool(command):
    if command:
        return command
    if os.name != "nt":
        tool = shutil.which("rcodesign")
        check(tool, "Install rcodesign or specify --rcodesign PATH")
        return tool
    archive = CACHE / "rcodesign.zip"
    if not archive.is_file():
        part = archive.with_suffix(".part")
        subprocess.run(["curl.exe", "-fsSL", "--retry", "3", "--connect-timeout", "25",
                        "--max-time", "240", "-o", part, TOOL_URL], check=True)
        check_file(part, TOOL_SHA256)
        part.replace(archive)
    check_file(archive, TOOL_SHA256)
    with zipfile.ZipFile(archive) as z:
        return z.extract(f"{TOOL}/rcodesign.exe", CACHE / "rcodesign")


def stage(runtime, folder, version):
    """Extract only regular files. Never resolve macOS symlinks on the host."""
    app = folder / f"{NAME}.app"
    contents = app / "Contents"
    resources = contents / "Resources"
    links, executables = {}, set()
    with zipfile.ZipFile(runtime) as z:
        check(z.read("version").decode().strip() == VERSION, "Unexpected Electron version")
        for entry in z.infolist():
            path = entry.filename
            if not path.startswith("Electron.app/"):
                continue
            if path.endswith(("/default_app.asar", "/electron.icns")):
                continue
            path = path.replace("Electron.app/", f"{NAME}.app/", 1)
            path = path.replace("Electron Helper", f"{NAME} Helper")
            if path == f"{NAME}.app/Contents/MacOS/Electron":
                path = f"{NAME}.app/Contents/MacOS/{NAME}"
            output = folder / path
            mode = entry.external_attr >> 16
            if entry.is_dir():
                output.mkdir(parents=True, exist_ok=True)
            elif stat.S_ISLNK(mode):
                links[path] = (mode, z.read(entry))
            else:
                if mode & 0o111:
                    executables.add(path)
                output.parent.mkdir(parents=True, exist_ok=True)
                with z.open(entry) as src, output.open("wb") as dst:
                    shutil.copyfileobj(src, dst, 1024 * 1024)
        for source, target in [("LICENSE", "LICENSE.electron.txt"),
                               ("LICENSES.chromium.html", "LICENSES.chromium.html")]:
            (resources / target).write_bytes(z.read(source))
    check(len(links) == 14 and len(executables) == 14, "Unexpected runtime layout")
    shutil.copytree(APP, resources / "app")
    shutil.copyfile(ICON, resources / f"{NAME}.icns")
    for bundle in [app, *sorted((contents / "Frameworks").glob("*.app"))]:
        plist = bundle / "Contents/Info.plist"
        info = plistlib.loads(plist.read_bytes())
        for key in list(info):
            if key == "ElectronAsarIntegrity" or key.endswith("UsageDescription"):
                del info[key]
        identifier = BUNDLE_ID
        if bundle == app:
            info.update(CFBundleIconFile=f"{NAME}.icns",
                        LSApplicationCategoryType="public.app-category.education")
        else:
            suffix = bundle.stem.removeprefix(f"{NAME} Helper").strip(" ()")
            identifier += ".helper" + (f".{suffix.lower()}" if suffix else "")
        info.update(CFBundleIdentifier=identifier, CFBundleExecutable=bundle.stem,
                    CFBundleName=bundle.stem, CFBundleDisplayName=bundle.stem,
                    CFBundleVersion=version, CFBundleShortVersionString=version,
                    NSCameraUsageDescription=CAMERA)
        plist.write_bytes(plistlib.dumps(info))
    return app, links, executables


def sign_bundle(tool, app):
    # Sign the actual versioned framework bodies first. Only the outer signing
    # pass needs the unversioned executable and Info.plist paths. Temporary
    # hard links supply these on Windows without requiring developer mode.
    def sign(path, *args):
        subprocess.run([tool, "--config-file", "/dev/null", "sign",
                        "--timestamp-url", "none", *args, path],
                       check=True, stdout=subprocess.DEVNULL)

    nested = app / "Contents/Frameworks"
    for child in sorted(nested.glob("*.app")):
        sign(child)
    for framework in sorted(nested.glob("*.framework")):
        version = framework / "Versions/A"
        sign(version)
        (framework / "Resources").mkdir()
        for alias in ["Resources/Info.plist", framework.stem]:
            os.link(version / alias, framework / alias)
    sign(app, "--shallow")
    for framework in nested.glob("*.framework"):
        (framework / framework.stem).unlink()
        (framework / "Resources/Info.plist").unlink()
        (framework / "Resources").rmdir()


def make_zip(output, app, links, executables, compression=zipfile.ZIP_DEFLATED):
    # ZipInfo defaults to DOS attributes on Windows. Explicit Unix metadata
    # lets Archive Utility restore the original framework structure and modes.
    with zipfile.ZipFile(output, "w") as z:
        def add(name, mode, data):
            entry = zipfile.ZipInfo(name)
            entry.create_system = 3
            entry.external_attr = (mode << 16) | (0x10 if stat.S_ISDIR(mode) else 0)
            if isinstance(data, bytes):
                z.writestr(entry, data)
            else:
                entry.compress_type = compression
                with data.open("rb") as src, z.open(entry, "w") as dst:
                    shutil.copyfileobj(src, dst, 1024 * 1024)

        for item in [app, *sorted(app.rglob("*"))]:
            name = item.relative_to(app.parent).as_posix()
            if item.is_dir():
                add(name + "/", stat.S_IFDIR | 0o755, b"")
            else:
                add(name, stat.S_IFREG | (0o755 if name in executables else 0o644), item)
        for name, (mode, target) in sorted(links.items()):
            add(name, mode, target)


def check_signature(data, arch, name, slots):
    """Check the Mach-O architecture, ad-hoc flag, page hashes and bundle slots."""
    cpu = 0x0100000C if arch == "arm64" else 0x01000007
    check(struct.unpack_from("<II", data) == (0xfeedfacf, cpu), f"Wrong architecture: {name}")
    offset = 32
    for _ in range(struct.unpack_from("<I", data, 16)[0]):
        cmd, length = struct.unpack_from("<II", data, offset)
        if cmd == 0x1d:  # LC_CODE_SIGNATURE
            start = struct.unpack_from("<I", data, offset + 8)[0]
            break
        offset += length
    else:
        raise ValueError(f"No code signature: {name}")
    signature = data[start:]
    magic, _, count = struct.unpack_from(">III", signature)
    check(magic == 0xfade0cc0, f"Invalid signature: {name}")
    blobs = {}
    for i in range(count):
        key, off = struct.unpack_from(">II", signature, 12 + i * 8)
        size = struct.unpack_from(">I", signature, off + 4)[0]
        blobs[key] = signature[off:off + size]
    cd = blobs[0]
    flags, hashes, _, special, pages, limit = struct.unpack_from(">6I", cd, 12)
    check(flags & 2 and cd[36:38] == bytes([32, 2]), f"Expected SHA-256 ad-hoc signature: {name}")
    step = 1 << cd[39]
    check(limit == start and pages == (limit + step - 1) // step, f"Bad signature bounds: {name}")
    for i in range(pages):
        digest = hashlib.sha256(data[i * step:min(limit, (i + 1) * step)]).digest()
        check(digest == cd[hashes + i * 32:hashes + (i + 1) * 32], f"Page hash mismatch: {name}")
    for slot, body in slots.items():
        pos = hashes - slot * 32
        check(special >= slot and hashlib.sha256(body).digest() == cd[pos:pos + 32],
              f"Bundle slot {slot} mismatch: {name}")
    return hashlib.sha256(cd).digest()[:20]


def verify(path, arch, links, executables):
    top = f"{NAME}.app/Contents/"
    with zipfile.ZipFile(path) as z:
        names = set(z.namelist())
        check(len(names) == len(z.infolist()) and z.testzip() is None, "Invalid ZIP")
        check(top + "Resources/default_app.asar" not in names, "Default app still present")
        for key, (mode, target) in links.items():
            check(z.getinfo(key).external_attr >> 16 == mode and z.read(key) == target, key)
            dest = posixpath.normpath(posixpath.join(posixpath.dirname(key), target.decode()))
            dest = dest.replace("/Versions/Current/", "/Versions/A/")
            check(dest in names or dest + "/" in names, f"Broken framework link: {key}")
        slots, manifests, nested = {}, {}, {}
        for plist in sorted(n for n in names if n.endswith("/Info.plist")):
            raw = z.read(plist)
            info = plistlib.loads(raw)
            framework = info.get("CFBundlePackageType") == "FMWK"
            root = plist.removesuffix("Resources/Info.plist" if framework else "Info.plist")
            exe = root + ("" if framework else "MacOS/") + info["CFBundleExecutable"]
            manifest = z.read(root + "_CodeSignature/CodeResources")
            slots[exe] = {1: raw, 3: manifest}
            manifests[root] = plistlib.loads(manifest)["files2"]
            check(exe in executables, f"Missing executable: {exe}")
            if root == top:
                check(info["CFBundleIdentifier"] == BUNDLE_ID and info["NSCameraUsageDescription"] == CAMERA,
                      "Missing app ID or camera permission")
                check(z.read(top + "Resources/" + info["CFBundleIconFile"]) == ICON.read_bytes(), "Icon")
            else:
                nested[root.removesuffix("Versions/A/" if framework else "Contents/").rstrip("/")] = exe
        check(len(slots) == 9, "Missing signed bundle")
        cdhash = {}
        for exe in sorted(executables):
            check(z.getinfo(exe).external_attr >> 16 & 0o111 == 0o111, f"Not executable: {exe}")
            cdhash[exe] = check_signature(z.read(exe), arch, exe, slots.get(exe, {}))
        for root, files in manifests.items():
            for name, record in files.items():
                key = root + name
                if "cdhash" in record:
                    check(cdhash[nested.get(key, key)] == record["cdhash"], f"Nested signature: {key}")
                elif "hash2" in record:
                    check(hashlib.sha256(z.read(key)).digest() == record["hash2"], f"Resource: {key}")
        for source in APP.rglob("*"):
            if source.is_file():
                key = "Resources/app/" + source.relative_to(APP).as_posix()
                check(key in manifests[top] and z.read(top + key) == source.read_bytes(), f"Missing: {key}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rcodesign", help="Use an existing rcodesign executable")
    parser.add_argument("--arch", choices=ELECTRON, help="Build one architecture (default: both)")
    args = parser.parse_args()
    version = json.loads((APP / "package.json").read_text(encoding="utf8"))["version"]
    check((APP / "dist/index.html").exists(), "Run npm run desktop:prepare first")
    CACHE.mkdir(exist_ok=True, parents=True)
    output = OUTPUT / ("v" + version)
    output.mkdir(exist_ok=True, parents=True)
    tool = signing_tool(args.rcodesign)
    for arch in [args.arch] if args.arch else ELECTRON:
        runtime = BUILD / "runtime" / f"electron-v{VERSION}-darwin-{arch}.zip"
        if not runtime.is_file():
            runtime.parent.mkdir(exist_ok=True, parents=True)
            url = f"https://github.com/electron/electron/releases/download/v{VERSION}/{runtime.name}"
            with tempfile.TemporaryDirectory(dir=runtime.parent) as download:
                target = Path(download) / runtime.name
                subprocess.run(["curl.exe" if os.name == "nt" else "curl", "-fsSL", "--retry", "3",
                                "--connect-timeout", "25", "-o", target, url], check=True)
                check_file(target, ELECTRON[arch])
                target.replace(runtime)
        check_file(runtime, ELECTRON[arch])
        name = f"{NAME}-{version}-macOS-{arch}.zip"
        print(f"Packaging {name}", flush=True)
        with tempfile.TemporaryDirectory(dir=CACHE) as tmp:
            app, links, executables = stage(runtime, Path(tmp), version)
            sign_bundle(tool, app)
            archive = Path(tmp) / name
            make_zip(archive, app, links, executables)
            verify(archive, arch, links, executables)
            archive.replace(output / name)
        print(f"Verified {name}: {len(links)} symlinks, {len(executables)} ad-hoc signatures", flush=True)


if __name__ == "__main__":
    main()
