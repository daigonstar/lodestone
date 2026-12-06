#!/usr/bin/env bash
# Bump the version for Lodestone or Lodestone Beacon, and optionally commit, tag, and push.
#
#   scripts/bump-version.sh lodestone 0.3.2-rc.1 [--tag] [--push]
#   scripts/bump-version.sh lodestone hotfix     [--tag] [--push]   (auto-bumps patch: 0.3.1 -> 0.3.2)
#   scripts/bump-version.sh beacon    0.2.10     [--tag] [--push]
#   scripts/bump-version.sh beacon    hotfix     [--tag] [--push]   (auto-bumps patch: 0.2.9 -> 0.2.10)
set -euo pipefail
cd "$(dirname "$0")/.."

usage() {
  echo "Usage: $0 <lodestone|beacon> <version|hotfix|patch> [--tag] [--push]" >&2
  exit 1
}

target=${1:-}
version=${2:-}
[ -n "$target" ] && [ -n "$version" ] || usage
shift 2

do_tag=false
do_push=false
for arg in "$@"; do
  case "$arg" in
    --tag) do_tag=true ;;
    --push) do_tag=true; do_push=true ;;
    *) usage ;;
  esac
done

if [ "$version" = "hotfix" ] || [ "$version" = "patch" ]; then
  version=$(python3 - "$target" <<'EOF'
import json, pathlib, re, sys
t = sys.argv[1]
if t == "lodestone":
    cur = json.loads(pathlib.Path("lodestone/src-tauri/tauri.conf.json").read_text())["version"]
elif t == "beacon":
    m = re.search(r'^version = "([^"]+)"', pathlib.Path("beacon/app/Cargo.toml").read_text(), re.M)
    cur = m.group(1)
else:
    sys.exit(1)
maj, min_, pat = (int(x) for x in cur.split("-", 1)[0].split("."))
print(f"{maj}.{min_}.{pat + 1}")
EOF
)
fi

[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$ ]] || {
  echo "Version must be SemVer, e.g. 0.3.2 or 0.3.2-rc.1 (or 'hotfix'/'patch')" >&2
  exit 1
}

case "$target" in
  lodestone)
    tag="$version"
    python3 - "$version" <<'EOF'
import json, pathlib, re, sys
ver = sys.argv[1]
p = pathlib.Path("lodestone/src-tauri/tauri.conf.json")
d = json.loads(p.read_text())
d["version"] = ver
p.write_text(json.dumps(d, indent=2) + "\n")

p = pathlib.Path("lodestone/src-tauri/Cargo.toml")
p.write_text(re.sub(r'^version = ".*"', f'version = "{ver}"', p.read_text(), count=1, flags=re.M))

p = pathlib.Path("lodestone/src-tauri/Cargo.lock")
p.write_text(re.sub(r'(name = "lodestone"\r?\nversion = )"[^"]*"', rf'\g<1>"{ver}"', p.read_text(), count=1))
EOF
    files=(lodestone/src-tauri/tauri.conf.json lodestone/src-tauri/Cargo.toml lodestone/src-tauri/Cargo.lock)
    ;;
  beacon)
    tag="beacon-v$version"
    python3 - "$version" <<'EOF'
import pathlib, re, sys
ver = sys.argv[1]
p = pathlib.Path("beacon/app/Cargo.toml")
p.write_text(re.sub(r'^version = ".*"', f'version = "{ver}"', p.read_text(), count=1, flags=re.M))

p = pathlib.Path("beacon/Cargo.lock")
p.write_text(re.sub(r'(name = "lodestone-beacon"\r?\nversion = )"[^"]*"', rf'\g<1>"{ver}"', p.read_text(), count=1))
EOF
    files=(beacon/app/Cargo.toml beacon/Cargo.lock)
    ;;
  *)
    usage
    ;;
esac

echo "Updated $target to $version (${files[*]})."

if [ "$do_tag" = true ]; then
  git add "${files[@]}"
  if ! git diff --cached --quiet; then
    git commit -m "chore: bump $target to $version"
  fi
  git tag "$tag"
  echo "Created tag $tag."
  if [ "$do_push" = true ]; then
    branch=$(git rev-parse --abbrev-ref HEAD)
    git push origin "$branch" "refs/tags/$tag"
    echo "Pushed $branch and tag $tag."
  else
    echo "Next: git push origin HEAD refs/tags/$tag"
  fi
else
  echo "Next: review changes, commit, then tag with: git tag $tag && git push origin HEAD refs/tags/$tag"
fi
