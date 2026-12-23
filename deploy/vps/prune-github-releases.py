#!/usr/bin/env python3
"""Plan or remove old standalone builds while the deployment lock is held."""

import argparse
import json
import re
import shutil
import subprocess
from pathlib import Path
from time import time

BASE = Path("/opt/pmrfp/canonical")
RELEASES = BASE / "releases"
BUILD_NAME = re.compile(r"gh-[0-9a-f]{40}-[A-Za-z0-9]{6}")
ROLLBACK_BUILDS = 5
MIN_AGE_SECONDS = 48 * 60 * 60
LIVE_CONTAINERS = {"pmrfp-native-auth-candidate-1", "pmrfp-stripe-d1-writer-writer-1"}


def release_for(source):
    path = Path(source).resolve()
    relative = path.relative_to(RELEASES) if path.is_relative_to(RELEASES) else None
    if relative and relative.parts:
        return RELEASES / relative.parts[0]
    return None


def protected_releases():
    ids = subprocess.check_output(["docker", "ps", "-aq"], text=True).split()
    if not ids:
        raise RuntimeError("Docker did not report any containers")
    output = subprocess.check_output(
        ["docker", "inspect", "--format", "{{.Name}} {{json .Mounts}}", *ids], text=True
    )
    protected = set()
    active = set()
    seen_live = set()
    for line in output.splitlines():
        name, mounts = line.split(" ", 1)
        live = name.lstrip("/") in LIVE_CONTAINERS
        for mount in json.loads(mounts):
            source = Path(mount["Source"]).resolve()
            if RELEASES.is_relative_to(source):
                raise RuntimeError("A container mounts the release root or a parent")
            release = release_for(source)
            if release:
                protected.add(release)
                if live and mount["Destination"] == "/app" and release.is_dir():
                    active.add(release)
                    seen_live.add(name.lstrip("/"))
    if seen_live != LIVE_CONTAINERS:
        raise RuntimeError("Could not pin both live services to their release directories")

    # Nginx can reference a release by a file inside a broader bind mount.
    reference = re.compile(re.escape(str(RELEASES)) + r"/(gh-[0-9a-f]{40}-[A-Za-z0-9]{6})(?![\w-])")
    for file in [BASE / "nginx.conf", *BASE.glob("*.compose.yaml")]:
        for build in reference.findall(file.read_text()):
            protected.add(RELEASES / build)
    for alias in (BASE / "current", BASE.parent / "current"):
        if alias.is_symlink():
            release = release_for(alias)
            if release:
                protected.add(release)
    return protected, active


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="Remove the listed builds")
    parser.add_argument("--measure", action="store_true", help="Measure planned removals with du")
    args = parser.parse_args()

    if RELEASES.resolve() != RELEASES:
        raise RuntimeError("The release root must be a regular directory")
    protected, active = protected_releases()
    builds = [
        path for path in RELEASES.iterdir()
        if BUILD_NAME.fullmatch(path.name) and not path.is_symlink() and path.is_dir()
        and (path / "server.js").is_file() and (path / ".next" / "static").is_dir()
    ]
    builds.sort(key=lambda path: (path.stat().st_mtime, path.name), reverse=True)
    rollback = [path for path in builds if path not in active][:ROLLBACK_BUILDS]
    keep = protected | set(rollback)
    cutoff = time() - MIN_AGE_SECONDS
    removable = [path for path in builds if path not in keep and path.stat().st_mtime < cutoff]

    for path in builds:
        if path not in removable:
            print(f"Keep {path.name}")
    for path in removable:
        print(f"{'Remove' if args.apply else 'Would remove'} {path.name}", flush=True)
    if args.measure and removable:
        usage = subprocess.check_output(["du", "-sch", "--", *removable], text=True)
        print(f"Disk space in listed builds: {usage.splitlines()[-1].split()[0]}")
    if args.apply:
        for path in removable:
            # Refuse replacements or changed Docker mounts rather than deleting a live build.
            if path.is_symlink() or not path.is_dir():
                raise RuntimeError(f"Release changed during cleanup: {path}")
        protected_now, _ = protected_releases()
        if protected_now.intersection(removable):
            raise RuntimeError("Release references changed during cleanup")
        for path in removable:
            shutil.rmtree(path)
    print(f"{'Removed' if args.apply else 'Eligible'}: {len(removable)} of {len(builds)} GitHub builds")


if __name__ == "__main__":
    main()
