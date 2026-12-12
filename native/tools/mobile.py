#!/usr/bin/env python3
"""Process GitHub main pushes in order. Only the release Mac holds signing keys."""
import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path
import plistlib
import subprocess
import tempfile

REPO = "rnaud/playground"
TOOLS = Path(__file__).resolve().parent
ROOT = Path(os.environ.get("PLAYGROUND_REPO", TOOLS.parents[1]))
OUT = Path(os.environ.get("PLAYGROUND_OUTPUT", "/Volumes/Extra/Unity/Builds/Playground"))
APK = "Playground-arm64.apk"
INPUTS = ["native", "liberation/js", "liberation/assets", "bulwark/levels.js", "bulwark/geo.js",
          "condemned/structure.js", "condemned/levels.js", "undermine", "burrow", "shared", "getaway", "open-road", "automates/game.js", "automates/art.js", "colossus", "banjo-kazooie", "verdigris/game", "verdigris/engine", "hock-shop-blues/game.js", "hock-shop-blues/upa.js", "gloamhollow/engine", "gloamhollow/assets", "gloamhollow/level.js", "gloamhollow/main.js",
          "gloamhollow/THIRD_PARTY.md", "thornmeadow/actors.js", "thornmeadow/world.js", "thornmeadow/pixel.js",
          "long-noon", "firebreak", "tidewater", "pebblepaws", "tandem-rally", "topple", "floodgate", "chimes", "bramblewick/js",
          "qanat/assets", "qanat/main.js", "qanat/world.js", "qanat/maps.js", "qanat/maps16.js",
          "qanat/audio.js", "qanat/font.js", "qanat/journal.js"] + [
    "assets/previews/" + name + ".jpg" for name in ("pebblepaws", "tandem-rally", "murmuration", "topple", "floodgate", "chimes", "bramblewick", "qanat", "firebreak", "tidewater", "gloamhollow", "long-noon", "thornmeadow", "thornmeadow-survivors", "erosion", "liberation", "bulwark", "condemned", "undermine", "burrow", "getaway", "open-road", "automates", "voxels", "sprite-stacking", "hock-shop-blues", "verdigris", "colossus", "banjo-kazooie")]


def read(*args):
    return subprocess.check_output(args, text=True).strip()


def run(*args, **kwargs):
    subprocess.run(args, check=True, **kwargs)


def pending():
    if read("git", "remote", "get-url", "origin") not in (
        f"https://github.com/{REPO}.git", f"git@github.com:{REPO}.git"
    ):
        raise SystemExit("Unexpected release remote")
    run("git", "fetch", "-q", "origin", "main")
    runs = json.loads(read("gh", "run", "list", "-R", REPO, "--workflow", "mobile.yml",
                           "--event", "push", "--branch", "main", "--limit", "1000",
                           "--json", "databaseId,number,headSha,conclusion,status"))
    tags = set(read("git", "ls-remote", "--tags", "origin", "refs/tags/android-*").split())
    for job in sorted(runs, key=lambda j: j["number"]):
        job["tag"] = f"android-{job['databaseId']}"
        if "refs/tags/" + job["tag"] in tags:
            continue
        if job["status"] != "completed":
            print("Tests in progress", job["databaseId"])
            break
        if job["conclusion"] != "success":
            print("Skipped unsuccessful tests", job["databaseId"])
            continue
        run("git", "merge-base", "--is-ancestor", job["headSha"], "origin/main")
        yield job


def build(job, state):
    sha = job["headSha"]
    env = dict(os.environ, PLAYGROUND_OUTPUT=str(OUT), BUILD_NUMBER=str(job["number"] + 1),
               VERSION_CODE=str(300000000 + job["number"]))
    with tempfile.TemporaryDirectory(dir=OUT) as temp:
        source = Path(temp) / "native"
        tar = Path(temp) / "input.tar"
        run("git", "archive", "-o", tar, sha, *INPUTS)
        run("tar", "-xf", tar, "-C", temp)
        run("npm", "ci", "--ignore-scripts", "--prefix", source / "tools")
        run(source / "tools/android.sh", env=env)
        ios = OUT / "iPhoneProject"
        ios.mkdir(exist_ok=True)
        for folder in ("Assets", "Packages", "ProjectSettings"):
            run("rsync", "-a", "--delete", str(source / folder) + "/", ios / folder)
        run("rsync", "-a", "--exclude=node_modules", str(source / "tools") + "/", ios / "tools")
        run(ios / "tools/unity.sh", "Smoke", env=env)
        run(ios / "tools/unity.sh", "Device", env=env)
        archive = Path(subprocess.check_output([ios / "tools/archive.sh"], env=env, text=True).strip())
        app = archive / "Products/Applications/Playground.app"
        with (app / "Info.plist").open("rb") as file:
            info = plistlib.load(file)
        if info["CFBundleIdentifier"] != "com.rnaud.playground" or info["CFBundleVersion"] != env["BUILD_NUMBER"]:
            raise RuntimeError("Unexpected iPhone package or build number")
        state.update(sha=sha, archive=str(archive), digest=digest(), uploaded=False)


def digest():
    return hashlib.sha256((OUT / APK).read_bytes()).hexdigest()


def save(path, state):
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(state))
    temp.replace(path)


def publish(job, state, path):
    if state.get("sha") != job["headSha"] or state.get("digest") != digest():
        raise RuntimeError("Build missing or APK changed")
    run("shasum", "-a", "256", "-c", APK + ".sha256", cwd=OUT)
    if not state["uploaded"]:
        run(TOOLS / "testflight.sh", state["archive"])
        state["uploaded"] = True
        save(path, state)
    tag, sha = job["tag"], job["headSha"]
    run("gh", "release", "create", tag, APK, APK + ".sha256", "-R", REPO, "--target", sha, "--latest",
        "--title", f"Playground for Android · {sha[:7]}",
        "--notes", "Offline Unity build for ARM64 handhelds (Android 8+). Download Playground-arm64.apk. "
        "Left stick and A to choose, B to return. Includes 29 offline experiences. Tap Exit in any game to return to its page. "
        f"[Controls and build details](https://github.com/{REPO}/blob/{sha}/native/README.md).", cwd=OUT)
    assets = json.loads(read("gh", "release", "view", tag, "-R", REPO, "--json", "assets"))["assets"]
    if not any(a["name"] == APK and a["digest"] == "sha256:" + state["digest"] for a in assets):
        raise RuntimeError("Check the published digest")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["check", "build", "publish", "release"], default="check", nargs="?")
    parser.add_argument("--run", type=int, help="Only process this reviewed GitHub Actions run")
    args = parser.parse_args()
    os.chdir(ROOT)
    if args.action == "check":
        for job in pending():
            print(json.dumps(job))
        return
    OUT.mkdir(parents=True, exist_ok=True)
    with (OUT / "mobile.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        for job in pending():
            if args.run and job["databaseId"] != args.run:
                raise SystemExit("Expected another run at the head of the queue")
            print(job, flush=True)
            path = OUT / (job["tag"] + ".json")
            state = json.loads(path.read_text()) if path.exists() else {}
            if not state and args.action != "publish":
                build(job, state)
                save(path, state)
            if args.action != "build":
                publish(job, state, path)
            if args.run or args.action != "release":
                return


if __name__ == "__main__":
    main()
