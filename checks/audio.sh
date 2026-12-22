#!/usr/bin/env bash
# Run on one or more .dkmod files, assembling each import from its own directory.
set -euo pipefail
: "${SDK:?Set SDK to an absolute Digikit checkout path}"
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/node_modules"
ln -s "$SDK/node_modules/vitest" "$tmp/node_modules/vitest"
cp "$here/audio.test.ts" "$tmp/"
cat > "$tmp/config.mts" <<CONFIG
import {defineConfig} from 'vitest/config';
export default defineConfig({
  root:'$tmp',cacheDir:'$tmp/vite',
  resolve:{alias:{'@digi/sharc-rig-kit':'$SDK/packages/sharc-rig-kit/src/index.ts'}},
  test:{include:['audio.test.ts'],maxWorkers:1,testTimeout:60000}
});
CONFIG
if [ "$#" -eq 0 ]; then set -- "$here/../docs/downloads/autoeq-starter.dkmod"; fi
for file in "$@"; do
  lib="$(mktemp -d "$tmp/import.XXXXXX")"
  "$SDK/dist/patchkit/patchkit" --root "$lib" dkmod import "$(cd "$(dirname "$file")" && pwd)/$(basename "$file")" --dir "$lib"
  (cd "$SDK" && AEQ_SOURCE="$lib/autoeq" mise exec -- pnpm exec vitest run --config "$tmp/config.mts" --disableConsoleIntercept)
done
