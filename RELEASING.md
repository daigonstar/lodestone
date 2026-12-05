# Making a release

Lodestone and Lodestone Beacon use a 3-channel release pipeline (`dev` → `test` → `main` → `stable`):

- **Development (`dev/*` → `test`)** — All development happens on branches created from `test` (or `main`). Direct pushes to `test` and `main` are blocked; changes must be opened as a PR into `test` and wait for maintainer approval.
- **Nightly (`test` branch)** — Not automatic: merging into `test` builds nothing. When the maintainer says to publish, run the **Release builds** (Lodestone) and/or **Beacon release** (Beacon) workflow from GitHub Actions on the `test` branch with the tag box left empty (Actions → the workflow → Run workflow → Branch: `test`). That builds a Nightly (`<next-patch>-nightly.<YYYYMMDD>.<run_number>` or `beacon-v<next-patch>-nightly...`), patching versions only in CI without burning version numbers. Nightlies are published as non-draft pre-releases, Lodestone Flatpaks are pushed to the `nightly` OSTree branch on `gh-pages`, and old nightlies beyond the latest 5 are pruned automatically.
  - When a `test -> main` PR is merged and `test` is deleted, `.github/workflows/keep-test-branch.yml` automatically recreates `test` from `main`.
- **Pre-release (`X.Y.Z-rc.N` / `beacon-vX.Y.Z-rc.N` tags on `main`)** — Only `test` (or `hotfix/*` for urgent fixes) may PR into `main` (enforced by `.github/workflows/branch-policy.yml`). Tagging `main` with `-rc.N` publishes a non-draft GitHub pre-release (and pushes Lodestone Flatpaks to the `beta` OSTree branch, keeping `stable` isolated).
- **Stable (`X.Y.Z` / `beacon-vX.Y.Z` tags on `main`)** — Publishes Lodestone to `stable` (and the `stable` Flatpak OSTree branch), and creates Beacon stable releases as `--draft` for final review before publishing.
- **Hotfixes (`hotfix/*` → `main`)** — For urgent production fixes when `test` has unrelated work: branch `hotfix/<name>` from `main`, open a PR to `main` (passes CI + maintainer approval), and bump only the patch digit (`0.3.1` → `0.3.2`) with `scripts/bump-version.sh <lodestone|beacon> hotfix --tag --push` (no minor/major bump needed; CI nightlies on `test` never burn committed version numbers). Sync `main` back into `test` afterward via PR `main` → `test`.

## Releasing Lodestone

1. Bump the version (`lodestone/src-tauri/tauri.conf.json`, `lodestone/src-tauri/Cargo.toml`, `lodestone/src-tauri/Cargo.lock`), and for stable releases add a `<release>` entry to `lodestone/packaging/flatpak/io.github.daigonstar.Lodestone.metainfo.xml`:
   ```sh
   scripts/bump-version.sh lodestone 0.3.2-rc.1 --tag --push
   # or for stable:
   scripts/bump-version.sh lodestone 0.3.2 --tag --push
   ```
   GitHub Actions (`.github/workflows/release.yml`) builds the AppImage, `.deb`, binary tarball, Windows installer, and Flatpak (`.flatpak` bundle + updates the GitHub Pages Flatpak remote on `gh-pages`), creates the GitHub release and attaches them.
   - **One-time setup for the Flatpak remote**: enable GitHub Pages from the `gh-pages` branch in the repository settings, generate a GPG signing key (`gpg --quick-generate-key "Lodestone Flatpak" default default never`), and add the exported private key (`gpg --export-secret-keys --armor <KEY_ID>`) as the `FLATPAK_GPG_KEY` repository secret (and `FLATPAK_GPG_PASSPHRASE` if the key has a passphrase).
2. For stable releases, when CI finishes, run `scripts/release.sh <version> --upload`: it builds the Flatpak bundle from the tag, attaches it to the release, and updates both AUR packages in `lodestone/packaging/aur/` (version, checksums, `.SRCINFO`). Commit those.
3. Copy `PKGBUILD`, `.SRCINFO` and `lodestone.desktop` from each `lodestone/packaging/aur/<package>` folder into its AUR repository and push.
4. For Flathub: point the `tag` and `commit` in `lodestone/packaging/flatpak/io.github.daigonstar.Lodestone.yml` at the new tag, and if `Cargo.lock` changed, run `lodestone/packaging/flatpak/cargo-sources.py`.

## Releasing Lodestone Beacon

1. Bump the version (`beacon/app/Cargo.toml`, `beacon/Cargo.lock`) and push the tag:
   ```sh
   scripts/bump-version.sh beacon 0.2.10-rc.1 --tag --push
   # or for stable (creates a draft release for final review):
   scripts/bump-version.sh beacon 0.2.10 --tag --push
   ```
   GitHub Actions (`.github/workflows/beacon-release.yml`) builds the Linux Flatpak bundle, Windows zip, and Windows NSIS installer, and creates the GitHub release with `SHA256SUMS`.
