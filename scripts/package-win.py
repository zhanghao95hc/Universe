"""Build the Windows x64 ZIP and per-user NSIS installer from .build/app."""

import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import urllib.request
import zipfile


ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / '.build'
WORK = BUILD / 'win'
TOOLS = WORK / 'tools'
APP = BUILD / 'app'
ICON = ROOT / 'desktop/icons/Universe.ico'
INSTALLER = ROOT / 'desktop/win/installer.nsi'
RELEASE = ROOT / 'release'
RUNTIME = 'electron-v45.7.0-win32-x64.zip'
NSIS = 'nsis-3.13.zip'


def sha256(path):
    digest = hashlib.sha256()
    with path.open('rb') as source:
        for block in iter(lambda: source.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()


def cached(path, url, expected):
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.is_file():
        print(f'Downloading {path.name}', flush=True)
        with tempfile.TemporaryDirectory(dir=path.parent) as folder:
            temp = Path(folder) / path.name
            with urllib.request.urlopen(url, timeout=120) as source, temp.open('wb') as out:
                shutil.copyfileobj(source, out)
            if sha256(temp) != expected:
                raise ValueError(f'Unexpected SHA-256 for {url}')
            temp.replace(path)
    elif sha256(path) != expected:
        raise ValueError(f'Invalid cached file: {path}')
    return path


def stage(directory, version):
    runtime = cached(
        BUILD / 'runtime' / RUNTIME,
        'https://github.com/electron/electron/releases/download/v45.7.0/' + RUNTIME,
        '911cf1d9f6f0af55971f53a3e316b5c22706eaba6c54095f976446932c3cfd82',
    )
    editor = cached(
        TOOLS / 'rcedit-x64.exe',
        'https://github.com/electron/rcedit/releases/download/v2.0.0/rcedit-x64.exe',
        '3e7801db1a5edbec91b49a24a094aad776cb4515488ea5a4ca2289c400eade2a',
    )
    with zipfile.ZipFile(runtime) as archive:
        for member in archive.infolist():
            if member.filename != 'resources/default_app.asar':
                archive.extract(member, directory)
    exe = (directory / 'electron.exe').rename(directory / 'Universe.exe')
    subprocess.run([
        editor, exe,
        '--set-icon', ICON,
        '--set-file-version', version,
        '--set-product-version', version,
        '--set-version-string', 'FileDescription', 'Universe',
        '--set-version-string', 'ProductName', 'Universe',
        '--set-version-string', 'InternalName', 'Universe',
        '--set-version-string', 'OriginalFilename', 'Universe.exe',
        '--set-version-string', 'CompanyName', 'NEXUS LAB',
    ], check=True)
    shutil.copytree(APP, directory / 'resources/app')


def compile_setup(directory, files, version, out):
    nsis = cached(
        TOOLS / NSIS, 'https://downloads.sourceforge.net/project/nsis/NSIS%203/3.13/' + NSIS,
        'ba63dffc4410ee89193e1cb5a41989991bd77c61068da17e3156d136b7b0b3d8',
    )
    # Only remove files belonging to this package. Never recursively erase
    # the installation directory or the user's Electron profile.
    manifest = directory.parent / 'uninstall.nsh'
    parents = set()
    with manifest.open('w', encoding='utf-8-sig') as handle:
        for path in files:
            relative = path.relative_to(directory)
            if any(c in str(relative) for c in '$"'):
                raise ValueError(f'Invalid package filename: {relative}')
            print(f'Delete "$INSTDIR\\{relative}"', file=handle)
            parents.update(relative.parents)
        for parent in sorted(parents, reverse=True):
            if parent != Path('.'):
                print(f'RMDir "$INSTDIR\\{parent}"', file=handle)
    with zipfile.ZipFile(nsis) as archive:
        archive.extractall(directory.parent)
    compiler = directory.parent / 'nsis-3.13/Bin/makensis.exe'
    size_kib = sum(p.stat().st_size for p in files) // 1024
    subprocess.run([
        compiler, '/V2', '/WX', '/NOCONFIG', '/INPUTCHARSET', 'UTF8',
        f'/DVERSION={version}', f'/DSIZE_KIB={size_kib}',
        f'/DICON={ICON}', f'/DPAYLOAD={directory}', f'/DMANIFEST={manifest}',
        f'/DOUTPUT={out}', INSTALLER,
    ], check=True)


def main():
    if os.name != 'nt':
        raise SystemExit('Run the Windows packaging step on Windows.')
    for path in [APP / 'main.cjs', APP / 'dist/index.html', APP / 'package.json', ICON]:
        if not path.is_file():
            raise FileNotFoundError(path)
    version = json.loads((APP / 'package.json').read_text(encoding='utf-8'))['version']
    if not re.fullmatch(r'\d+\.\d+\.\d+', version):
        raise ValueError('Expected a numeric major.minor.patch version.')
    base = f'Universe-{version}-Windows-x64'
    WORK.mkdir(parents=True, exist_ok=True)
    output = RELEASE / ('v' + version)
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=WORK) as temporary:
        folder = Path(temporary)
        directory = folder / 'Universe'
        stage(directory, version)
        files = sorted(p for p in directory.rglob('*') if p.is_file())
        setup = folder / (base + '-Setup.exe')
        portable = folder / (base + '.zip')
        print('Building portable ZIP', flush=True)
        with zipfile.ZipFile(portable, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
            for path in files:
                archive.write(path, path.relative_to(folder))
        with zipfile.ZipFile(portable) as archive:
            bad = archive.testzip()
            if bad:
                raise ValueError(f'ZIP validation failed for {bad}')
        print(sha256(portable), portable.name, flush=True)
        portable.replace(output / portable.name)
        print('Building per-user installer', flush=True)
        compile_setup(directory, files, version, setup)
        print(sha256(setup), setup.name, flush=True)
        setup.replace(output / setup.name)


if __name__ == '__main__':
    main()
