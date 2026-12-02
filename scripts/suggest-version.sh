#!/usr/bin/env bash
# Inspect commits since the last stable release tag and recommend the next version
# for Lodestone and Lodestone Beacon.
#
#   scripts/suggest-version.sh [--markdown]
set -euo pipefail
cd "$(dirname "$0")/.."

markdown=false
if [ "${1:-}" = "--markdown" ]; then
  markdown=true
fi

python3 - "$markdown" <<'EOF'
import json
import pathlib
import re
import subprocess
import sys

markdown = sys.argv[1] == "true"

def git(*args):
    return subprocess.check_output(["git", *args], text=True, stderr=subprocess.DEVNULL).strip()

def latest_stable_tag(pattern):
    tags = git("tag", "--list", "--sort=-v:refname").splitlines()
    rx = re.compile(pattern)
    for t in tags:
        if rx.match(t):
            return t
    return None

def current_lodestone_version():
    return json.loads(pathlib.Path("src-tauri/tauri.conf.json").read_text())["version"]

def current_beacon_version():
    m = re.search(r'^version = "([^"]+)"', pathlib.Path("beacon/app/Cargo.toml").read_text(), re.M)
    return m.group(1) if m else "0.0.0"

def bump_semver(ver, kind):
    core = ver.split("-", 1)[0]
    maj, min_, pat = (int(x) for x in core.split("."))
    if kind == "major":
        return f"{maj + 1}.0.0"
    if kind == "minor":
        return f"{maj}.{min_ + 1}.0"
    if kind == "patch":
        return f"{maj}.{min_}.{pat + 1}"
    return core

def analyze(name, current_ver, tag, paths):
    rev_range = f"{tag}..HEAD" if tag else "HEAD"
    # Get commits touching paths
    log_out = git("log", rev_range, "--format=%H%x1f%s%x1f%b%x1e", "--", *paths)
    commits = []
    for entry in log_out.split("\x1e"):
        entry = entry.strip()
        if not entry:
            continue
        parts = entry.split("\x1f")
        sha, subj = parts[0], parts[1] if len(parts) > 1 else ""
        body = parts[2] if len(parts) > 2 else ""
        commits.append((sha, subj, body))

    # Also check if HEAD itself is a hotfix merge commit
    head_subj = git("log", "-1", "--format=%s", "HEAD")
    is_hotfix = bool(re.search(r"from .+/hotfix/", head_subj, re.I)) or head_subj.lower().startswith("hotfix")

    if not commits:
        return {
            "name": name,
            "current": current_ver,
            "tag": tag or "(none)",
            "count": 0,
            "bump": "none",
            "reason": f"No changes in {', '.join(paths)} since {tag or 'start'}",
            "next": None,
            "commits": [],
        }

    if is_hotfix:
        bump = "patch"
        reason = "Hotfix merge detected -> patch bump"
    else:
        bump = "patch"
        reason = "Fixes / maintenance changes"
        for _, subj, body in commits:
            if "BREAKING CHANGE" in body or re.match(r"^[a-z]+(\([^)]*\))?!:", subj):
                bump = "major"
                reason = f"Breaking change ({subj})"
                break
            if re.match(r"^(feat(\([^)]*\))?:|add\b|implement\b|support\b)", subj, re.I):
                bump = "minor"
                reason = f"New feature ({subj})"

    nxt = bump_semver(current_ver, bump)
    return {
        "name": name,
        "current": current_ver,
        "tag": tag or "(none)",
        "count": len(commits),
        "bump": bump,
        "reason": reason,
        "next": nxt,
        "commits": [s for _, s, _ in commits[:8]],
    }

lodestone_tag = latest_stable_tag(r"^v?[0-9]+\.[0-9]+\.[0-9]+$")
beacon_tag = latest_stable_tag(r"^beacon-v[0-9]+\.[0-9]+\.[0-9]+$")

results = [
    analyze("lodestone", current_lodestone_version(), lodestone_tag, ["src-tauri", "ui", "packaging", "assets"]),
    analyze("beacon", current_beacon_version(), beacon_tag, ["beacon"]),
]

if markdown:
    print("## Version Helper Recommendation\n")
    print("| Component | Current | Last Tag | Commits | Recommended Bump | Suggested Version |")
    print("|---|---|---|---:|---|---|")
    for r in results:
        sug = f"`{r['next']}` (or `{r['next']}-rc.1`)" if r["next"] else "No release needed"
        print(f"| **{r['name']}** | `{r['current']}` | `{r['tag']}` | {r['count']} | `{r['bump']}` | {sug} |")
    print()
    for r in results:
        if not r["next"]:
            continue
        print(f"### {r['name']} ({r['reason']})")
        for s in r["commits"]:
            print(f"- {s}")
        print("\n```sh")
        print(f"# Pre-release (RC):")
        print(f"scripts/bump-version.sh {r['name']} {r['next']}-rc.1 --tag --push")
        print(f"# Stable release:")
        print(f"scripts/bump-version.sh {r['name']} {r['next']} --tag --push")
        print("```\n")
else:
    for r in results:
        print(f"=== {r['name']} ===")
        print(f"  Current version : {r['current']}")
        print(f"  Last stable tag : {r['tag']}")
        print(f"  Commits touched : {r['count']}")
        print(f"  Recommendation  : {r['bump']} ({r['reason']})")
        if r["next"]:
            print(f"  Suggested RC    : {r['next']}-rc.1  ->  scripts/bump-version.sh {r['name']} {r['next']}-rc.1 --tag --push")
            print(f"  Suggested Stable: {r['next']}       ->  scripts/bump-version.sh {r['name']} {r['next']} --tag --push")
        else:
            print("  No release needed.")
        print()
EOF
