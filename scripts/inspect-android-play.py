"""Offline checks for the resolved release manifest, Hermes payload and ELF load segments."""

import os
import struct
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from zipfile import ZipFile


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def check_elf(data):
    require(data[:4] == b"\x7fELF" and data[5] == 1, "Unexpected native library")
    wide = data[4] == 2
    start = struct.unpack_from("<Q" if wide else "<I", data, 32 if wide else 28)[0]
    size, count = struct.unpack_from("<HH", data, 54 if wide else 42)
    loads = 0
    for i in range(count):
        pos = start + i * size
        if struct.unpack_from("<I", data, pos)[0] == 1:
            loads += 1
            alignment = struct.unpack_from(
                "<Q" if wide else "<I", data, pos + (48 if wide else 28)
            )[0]
            require(alignment >= 16384, "Unaligned 64-bit ELF load segment")
    require(loads, "No ELF load segments")


def check_bundle(path):
    xml = Path(
        "apps/mobile/android/app/build/intermediates/merged_manifest/release/"
        "processReleaseMainManifest/AndroidManifest.xml"
    )
    manifest = ET.parse(xml).getroot()
    android = "{http://schemas.android.com/apk/res/android}"
    app = manifest.find("application")
    env = os.environ
    package, host = env["HOOSH_PLAY_PACKAGE"], env["HOOSH_PLAY_HOST"]
    require(manifest.get("package") == package, "Package mismatch")
    for attr, key in (
        ("versionName", "HOOSH_PLAY_VERSION_NAME"),
        ("versionCode", "HOOSH_PLAY_VERSION_CODE"),
    ):
        require(manifest.get(android + attr) == env[key], "Version mismatch")
    require(app.get(android + "debuggable", "false") == "false", "Debuggable app")
    for attr in ("allowBackup", "usesCleartextTraffic"):
        require(app.get(android + attr) == "false", "Unsafe release manifest")
    require(
        not any(
            p.get(android + "name") == "android.permission.QUERY_ALL_PACKAGES"
            for p in manifest.findall("uses-permission")
        ),
        "Broad app visibility",
    )
    require(
        any(
            node.get(android + "autoVerify") == "true"
            and any(
                data.get(android + "host") == host
                and data.get(android + "scheme") == "https"
                and data.get(android + "path") == "/auth/callback"
                for data in node.findall("data")
            )
            for node in app.findall("activity/intent-filter")
        ),
        "Missing verified link filter",
    )
    with ZipFile(path) as archive:
        binary = archive.read("base/manifest/AndroidManifest.xml")
        require(
            all(v.encode() in binary for v in (package, host, "/auth/callback")),
            "Wrong packaged identity",
        )
        require(
            b"disconnect-dev" not in binary and b"exp+disconnect" not in binary,
            "Development filter remains",
        )
        policy = archive.read("base/res/xml/hoosh_development_network_security.xml")
        require(
            b"localhost" not in policy and b"127.0.0.1" not in policy,
            "Loopback exception remains",
        )
        js = archive.read("base/assets/index.android.bundle")
        require(
            js.startswith(bytes.fromhex("c61fbc03c103191f")), "Missing Hermes bytecode"
        )
        for key in ("EXPO_PUBLIC_HOOSH_ANDROID_CALLBACK", "EXPO_PUBLIC_SUPABASE_URL"):
            require(env[key].encode() in js, "Incorrect embedded public configuration")
        libs = [
            name
            for name in archive.namelist()
            if name.startswith("base/lib/") and name.endswith(".so")
        ]
        abis = {name.split("/")[2] for name in libs}
        require("arm64-v8a" in abis and "x86_64" in abis, "Missing 64-bit ABI")
        for name in libs:
            if name.split("/")[2] in ("arm64-v8a", "x86_64"):
                check_elf(archive.read(name))
        print(
            f"Checked {len(libs)} libraries across {sorted(abis)} and 64-bit ELF alignment."
        )


if __name__ == "__main__":
    check_bundle(sys.argv[1])
