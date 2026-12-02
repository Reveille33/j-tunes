#!/bin/sh
# Check each packaged Mac app: ad-hoc signature, matching better-sqlite3
# architecture, and a short launch that stays up.
set -eu

root=${1:-release}
fail=0

die_check() {
  echo "$1"
  fail=1
}

check() {
  app=$1
  expected=$2
  node=$app/Contents/Resources/app.asar.unpacked/node_modules/better-sqlite3/build/Release/better_sqlite3.node
  exe=$app/Contents/MacOS/j-Tunes
  plist=$app/Contents/Info.plist
  sig=$(mktemp)

  echo "=== $app ==="
  if [ ! -d "$app" ] || [ ! -f "$node" ] || [ ! -f "$exe" ]; then
    die_check "missing app, executable, or better-sqlite3.node"
    find "$root" -name '*.app' -o -name '*.node' -print 2>/dev/null || true
    rm -f "$sig"
    return
  fi

  bundle_id=$(plutil -extract CFBundleIdentifier raw -o - "$plist")
  bundle_exe=$(plutil -extract CFBundleExecutable raw -o - "$plist")
  echo "CFBundleIdentifier=$bundle_id CFBundleExecutable=$bundle_exe"
  if [ "$bundle_id" != "com.jtunes.app" ] || [ "$bundle_exe" != "j-Tunes" ]; then
    die_check "Info.plist identifier or executable name is wrong"
  fi

  echo "-- lipo --"
  exe_arch=$(lipo -info "$exe")
  node_arch=$(lipo -info "$node")
  echo "$exe_arch"
  echo "$node_arch"
  file "$exe"
  file "$node"
  case $exe_arch in
    *"is architecture: $expected") ;;
    *) die_check "executable is not $expected" ;;
  esac
  case $node_arch in
    *"is architecture: $expected") ;;
    *) die_check "better-sqlite3 is not $expected" ;;
  esac

  echo "-- codesign -dv --verbose=4 --"
  if codesign -dv --verbose=4 "$app" >"$sig" 2>&1; then
    cat "$sig"
  else
    cat "$sig"
    die_check "codesign -dv failed"
  fi
  grep -q "Signature=adhoc" "$sig" || die_check "signature is not ad-hoc"
  grep -q "Identifier=com.jtunes.app" "$sig" || die_check "signature identifier is not com.jtunes.app"
  grep -q "TeamIdentifier=not set" "$sig" || die_check "signature has a team id"
  grep -q "Mach-O thin ($expected)" "$sig" || die_check "signed bundle arch is not $expected"

  echo "-- codesign --verify --deep --strict --"
  if ! codesign --verify --deep --strict --verbose=2 "$app"; then
    die_check "deep signature verify failed"
  fi
  if ! codesign --verify --strict "$exe"; then
    die_check "main executable signature verify failed"
  fi
  if ! codesign --verify --strict "$node"; then
    die_check "better-sqlite3 signature verify failed"
  fi
  rm -f "$sig"
}

launch() {
  label=$1
  exe=$2
  shift 2
  data=$(mktemp -d)
  log=$(mktemp)
  echo "=== launch $label ==="
  "$@" "$exe" --user-data-dir="$data" >"$log" 2>&1 &
  pid=$!
  sleep 6
  if kill -0 "$pid" 2>/dev/null; then
    echo "$label still running after 6s (pid $pid)"
    tail -n 40 "$log" || true
    pkill -P "$pid" 2>/dev/null || true
    kill "$pid" 2>/dev/null || true
    sleep 1
    kill -9 "$pid" 2>/dev/null || true
  else
    echo "$label exited before 6s"
    cat "$log" || true
    wait "$pid" 2>/dev/null || true
    fail=1
  fi
  pkill -f "user-data-dir=$data" 2>/dev/null || true
  rm -rf "$data"
  rm -f "$log"
}

check "$root/mac-arm64/j-Tunes.app" arm64
check "$root/mac/j-Tunes.app" x86_64

host=$(uname -m)
echo "=== host $host ==="
if [ "$host" = "arm64" ]; then
  launch "Apple silicon" "$root/mac-arm64/j-Tunes.app/Contents/MacOS/j-Tunes"
  if arch -x86_64 /usr/bin/true >/dev/null 2>&1; then
    launch "Intel under Rosetta" "$root/mac/j-Tunes.app/Contents/MacOS/j-Tunes" arch -x86_64
  else
    echo "Rosetta is not available; Intel launch skipped"
  fi
elif [ "$host" = "x86_64" ]; then
  launch "Intel" "$root/mac/j-Tunes.app/Contents/MacOS/j-Tunes"
else
  echo "unknown host arch $host; launch skipped"
fi

echo "=== artifacts ==="
ls -lh "$root"/*.dmg "$root"/*.zip

exit "$fail"
