#!/bin/bash
# egg-tools: extra 3D and programming tools for this computer. Nothing here is installed by itself.
#   egg-tools list              what there is, with versions
#   egg-tools check [name]      does it work
#   egg-tools cad               build123d, trimesh and manifold3d: exact parts written in Python
#   egg-tools garycad           GaryCAD, a CAD program for AI helpers, in its own environment
#   egg-tools blood             the Blood programming language (experiment)
#   egg-tools NAME --dry-run    only show what would be installed and where
# Everything goes to /drive/tools, which stays when the computer is set back to an earlier state.
set -euo pipefail
export LC_ALL=C.UTF-8
umask 022
ROOT=${EGG_TOOLS_ROOT:-/drive/tools}
# /shared is the same folder on both computers, so only one of the two installs at a time.
LOCK=${EGG_TOOLS_LOCK:-/shared/.egg-tools.lock}
NAMES="cad garycad blood"

PYTHON=3.13.11 UV=0.9.17
CAD="build123d==0.14.0 trimesh==5.2.6 manifold3d==4.0.0"
GARYCAD=v3.2.0 GARYCAD_FROM=https://github.com/3d3dcanada/forma-desktop
BLOOD=v0.0.30 BLOOD_FROM=https://github.com/anomalyco/blood
# What those packages need themselves is taken as it was on this day, so both computers get the same.
DAY=2027-01-02T00:00:00Z
INDEX=https://pypi.org/simple
# Read on the GitHub pages of the two releases on 2027-01-01. Nothing else is accepted; a new version needs a new value.
GARYCAD_COMMIT="ddf4c2c047783989b4a4d2614d2e70fb4b56bcd6"
BLOOD_SHA256="634709a5df3dcea0b6922ad6d48c426cfe92987f1457c4a13e678ab4915cf1ab"

die() { local code=$1; shift; printf 'egg-tools: %s\n' "$*" >&2; exit "$code"; }
usage() { die 2 "$1 See: egg-tools list"; }
known() { case " $NAMES " in *" $1 "*) ;; *) return 1 ;; esac; }
get() { curl -fsSL --proto '=https' --proto-redir '=https' --retry 2 --connect-timeout 30 -o "$2" -- "$1"; }

# What a finished install writes into its folder. A folder without it is a broken-off install.
pins() {
  case $1 in
    cad) echo "python==$PYTHON $CAD" ;;
    garycad) echo "python==$PYTHON garycad $GARYCAD" ;;
    blood) echo "blood $BLOOD" ;;
  esac
}
about() {
  case $1 in
    cad) echo "$CAD" ;;
    garycad) echo "GaryCAD $GARYCAD" ;;
    blood) echo "Blood $BLOOD, early experiment" ;;
  esac
}
need_mb() { case $1 in cad|garycad) echo 4000 ;; blood) echo 3000 ;; esac; }
state() {
  if [ ! -e "$ROOT/$1" ]; then echo "not installed"
  elif [ ! -e "$ROOT/$1/.egg-tools" ]; then echo "not finished, run: egg-tools $1"
  elif [ "$(cat "$ROOT/$1/.egg-tools")" != "$(pins "$1")" ]; then echo "another version, run: egg-tools $1"
  else echo installed; fi
}
installed() { [ "$(state "$1")" = installed ]; }

list() {
  local n
  for n in $NAMES; do echo "$n ($(about "$n")): $(state "$n")"; done
  echo "Install one with: egg-tools NAME    Look first: egg-tools NAME --dry-run"
}

works() {
  case $1 in
    cad) "$ROOT/cad/bin/python" -I -c 'import build123d, manifold3d, trimesh' ;;
    garycad) "$ROOT/garycad/bin/python" -I -c 'import forma_mcp' ;;
    blood) command -v clang >/dev/null || { echo "clang is missing" >&2; return 1; }
      (cd "$ROOT/blood" && sha256sum --status -c .program.sha256) ;;
  esac
}
check() {
  local n bad=0 state
  for n in ${1:-$NAMES}; do
    state=$(state "$n")
    if [ "$state" = installed ]; then
      if works "$n"; then state="works"; else state="installed, but it does not work"; bad=1; fi
    elif [ $# -gt 0 ]; then bad=1; fi
    echo "$n ($(about "$n")): $state"
  done
  return $bad
}

plan() {
  echo "$1 goes to $ROOT/$1"
  case $1 in
    cad|garycad) echo "  Python $PYTHON in $ROOT/python, made with uv $UV in $ROOT/uv" ;;
  esac
  case $1 in
    cad) printf '  %s\n' $CAD; echo "  from $INDEX, every file checked against its SHA-256" ;;
    garycad) echo "  GaryCAD $GARYCAD from $GARYCAD_FROM"
      echo "  This source has no published checksum. Its git commit is checked and kept${GARYCAD_COMMIT:+: $GARYCAD_COMMIT}"
      echo "  the packages it needs from $INDEX, every file checked against its SHA-256" ;;
    blood) echo "  Blood $BLOOD from $BLOOD_FROM, program in $ROOT/bin/blood"
      echo "  SHA-256 checked${BLOOD_SHA256:+: $BLOOD_SHA256}. It comes from the same project, so it shows a broken download, not an honest publisher."
      echo "  needs clang, added with pacman if it is missing" ;;
  esac
  echo "  needs $(need_mb "$1") MB free"
}

room() {
  local need free dir=$ROOT
  need=$(need_mb "$1")
  while [ ! -d "$dir" ] && [ "$dir" != / ] && [ "$dir" != . ]; do dir=$(dirname "$dir"); done
  free=$(df -Pk "$dir" | awk 'NR==2 {print $4}')
  [[ $free =~ ^[0-9]+$ ]] || die 3 "The free space of $dir could not be read. Nothing was changed."
  free=$((free / 1024))
  [ "$free" -ge "$need" ] || die 3 "Only $free MB are free, $1 needs $need MB. Nothing was changed."
}

get_uv() {
  [ -e "$ROOT/uv/.egg-tools" ] && [ "$(cat "$ROOT/uv/.egg-tools")" = "$UV" ] && return
  echo "Getting uv $UV"
  get "https://pypi.org/pypi/uv/$UV/json" "$WORK/uv.json"
  python3 -I -c 'import json, sys
files = json.load(open(sys.argv[1], encoding="utf8"))["urls"]
if not files: sys.exit("no files")
print("uv==" + sys.argv[2], *("--hash=sha256:" + f["digests"]["sha256"] for f in files))' "$WORK/uv.json" "$UV" > "$WORK/uv.txt"
  rm -rf "${ROOT:?}/uv"
  python3 -I -m venv "$ROOT/uv"
  "$ROOT/uv/bin/python" -I -m pip --isolated --disable-pip-version-check install -q --index-url "$INDEX" --only-binary :all: --no-deps --require-hashes -r "$WORK/uv.txt"
  echo "$UV" > "$ROOT/uv/.egg-tools"
}

# environment NAME REQUIREMENTS: first the full list with checksums, and only then is an older version replaced.
environment() {
  local name=${1:?} uv=$ROOT/uv/bin/uv
  local dir=$ROOT/$name
  get_uv
  export UV_PYTHON_INSTALL_DIR="$ROOT/python" UV_CACHE_DIR="$WORK/cache" UV_NO_CONFIG=1 TMPDIR="$WORK"
  "$uv" python install --no-bin "$PYTHON"
  "$uv" venv -q --managed-python --no-project --python "$PYTHON" "$WORK/empty"
  "$uv" pip compile -q --python "$WORK/empty/bin/python" --default-index "$INDEX" --only-binary :all: --exclude-newer "$DAY" --generate-hashes -o "$WORK/lock.txt" "$2"
  rm -rf "${ROOT:?}/${name:?}"
  "$uv" venv -q --managed-python --no-project --python "$PYTHON" "$dir"
  cp "$WORK/lock.txt" "$dir/requirements.lock"
  "$uv" pip install --python "$dir/bin/python" --default-index "$INDEX" --only-binary :all: --require-hashes -r "$dir/requirements.lock"
}

install_cad() {
  printf '%s\n' $CAD > "$WORK/requirements.in"
  environment cad "$WORK/requirements.in"
  cp "$WORK/requirements.in" "$ROOT/cad/requirements.in"
}

install_garycad() {
  local src=$WORK/garycad-source commit want=$GARYCAD_COMMIT
  git init -q "$src"
  git -C "$src" -c transfer.fsckObjects=true fetch -q --depth 1 "$GARYCAD_FROM" "refs/tags/$GARYCAD"
  commit=$(git -C "$src" rev-parse 'FETCH_HEAD^{commit}')
  [[ $commit =~ ^[0-9a-f]{40}$ ]] || die 5 "The commit of GaryCAD $GARYCAD could not be read."
  if [ -z "$want" ] && [ -e "$ROOT/garycad-$GARYCAD.commit" ]; then want=$(cat "$ROOT/garycad-$GARYCAD.commit"); fi
  [ -z "$want" ] || [ "$want" = "$commit" ] || die 5 "GaryCAD $GARYCAD is now commit $commit, expected $want. Nothing was installed."
  echo "GaryCAD $GARYCAD is commit $commit"
  echo "$commit" > "$ROOT/garycad-$GARYCAD.commit"
  git -C "$src" checkout -q "$commit"
  environment garycad "$src/pyproject.toml"
  "$ROOT/uv/bin/uv" pip install --python "$ROOT/garycad/bin/python" --default-index "$INDEX" --exclude-newer "$DAY" --no-deps "$src"
}

install_blood() {
  local picked url sum file program
  [ "$(uname -m)" = x86_64 ] || die 1 "Blood is only prepared for x86_64 here."
  # No database refresh: on Arch, one package from a newer day can break the others.
  command -v clang >/dev/null || sudo pacman -S --noconfirm --needed clang ||
    die 1 "clang could not be added. The package list may be old. A full update (sudo pacman -Syu) helps; freeze the computer first."
  get "https://api.github.com/repos/${BLOOD_FROM#https://github.com/}/releases/tags/$BLOOD" "$WORK/release.json"
  picked=$(python3 -I -c 'import json, re, sys
base = sys.argv[2]; fits = []
for a in json.load(open(sys.argv[1], encoding="utf8")).get("assets", []):
    name = a.get("name", "")
    if re.fullmatch(r"[\w.+-]*linux[\w.+-]*\.(tar\.(gz|xz|zst|bz2)|tgz)", name) and re.search(r"x86_64|x86-64|x64|amd64", name):
        fits.append((name, a.get("browser_download_url", ""), a.get("digest") or ""))
if len(fits) != 1: sys.exit("Expected one Linux x86-64 archive, found: " + (", ".join(f[0] for f in fits) or "none"))
name, url, digest = fits[0]
if url != base + name or not re.fullmatch("sha256:[0-9a-f]{64}", digest): sys.exit("The release gives no usable address or checksum.")
print(url, digest[7:])' "$WORK/release.json" "$BLOOD_FROM/releases/download/$BLOOD/") || die 5 "Blood was not installed."
  read -r url sum <<< "$picked"
  [ -z "$BLOOD_SHA256" ] || [ "$BLOOD_SHA256" = "$sum" ] || die 5 "The release now names checksum $sum, expected $BLOOD_SHA256. Nothing was installed."
  file=$WORK/${url##*/}
  get "$url" "$file"
  echo "$sum  $file" | sha256sum --status -c - || die 5 "The download does not have the expected checksum, so it was deleted and nothing was installed."
  mkdir "$WORK/blood"
  tar --no-same-owner -xf "$file" -C "$WORK/blood"
  program=$(cd "$WORK/blood" && find . -type f -name blood)
  [ -n "$program" ] && [ "$(wc -l <<< "$program")" = 1 ] || die 1 "The archive does not hold exactly one program called blood."
  chmod 755 "$WORK/blood/$program"
  (cd "$WORK/blood" && sha256sum "$program" > .program.sha256)
  rm -rf "${ROOT:?}/blood"; mv "$WORK/blood" "$ROOT/blood"
  mkdir -p "$ROOT/bin"; ln -sfn "../blood/${program#./}" "$ROOT/bin/blood"
}

install_tool() {
  if installed "$1" && works "$1"; then echo "$1 is already installed in $ROOT/$1"; return; fi
  room "$1"
  [ "$(id -u)" != 0 ] || die 1 "Run it as yourself, without sudo."
  exec 9>> "$LOCK" || die 1 "The lock $LOCK could not be opened."
  flock -n 9 || die 4 "Another install is running on one of the two computers. Try again when it is done."
  plan "$1"
  mkdir -p "$ROOT"; WORK=$ROOT/.work
  rm -rf "${ROOT:?}/.work"; mkdir "$WORK"
  trap 'rm -rf "${ROOT:?}/.work"' EXIT
  "install_$1"
  works "$1" || die 1 "$1 was installed, but it does not start. Run egg-tools $1 again to start over."
  pins "$1" > "$WORK/done"; mv "$WORK/done" "$ROOT/$1/.egg-tools"
  echo "$1 is ready in $ROOT/$1"
  case $1 in
    cad) echo "Try: cd /drive/world && $ROOT/cad/bin/python /usr/local/share/egg/examples/part.py" ;;
    garycad) echo "Start its helper with: $ROOT/garycad/bin/python -m forma_mcp" ;;
    blood) echo "Start it with: $ROOT/bin/blood" ;;
  esac
}

case ${1:-list} in
  list) [ $# -le 1 ] || usage "list takes no name."; list ;;
  check) [ $# -le 2 ] || usage "check takes one name."
    [ $# -lt 2 ] || known "$2" || usage "There is no tool called $2."
    shift; check "$@" ;;
  -h|--help|help) sed -n '2,9s/^# //p' "$0" ;;
  *) known "$1" || usage "There is no tool called $1."
    if [ $# -eq 1 ]; then install_tool "$1"
    elif [ $# -eq 2 ] && [ "$2" = --dry-run ]; then room "$1"; plan "$1"; echo "This was only a look: nothing was downloaded or changed."
    else usage "Only one name, and --dry-run after it."; fi ;;
esac
