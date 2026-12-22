#!/usr/bin/env bash
# Import and compile with the Workbench library and a local copy of its WebAssembly tools.
set -euo pipefail
: "${SDK:?Set SDK to an absolute Digikit checkout path}"
: "${AEQ_WASM:?Set AEQ_WASM to a directory with patchkit.wasm and gcc-wasm/}"
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/node_modules"
ln -s "$SDK/node_modules/vitest" "$tmp/node_modules/vitest"
cp "$here/workbench.test.ts" "$tmp/"
cat > "$tmp/config.mts" <<CONFIG
import {defineConfig} from 'vitest/config';
export default defineConfig({
  root:'$tmp',cacheDir:'$tmp/vite',
  resolve:{alias:{'@digi/workbench-core':'$SDK/packages/workbench-core/src','@digi/dkglyph/build':'$SDK/packages/dkglyph/src/build.ts'}},
  test:{include:['workbench.test.ts'],maxWorkers:1,testTimeout:180000}
});
CONFIG
if [ "$#" -eq 0 ]; then set -- "$here/../docs/downloads/autoeq-starter.dkmod"; fi
for file in "$@"; do
  echo "Testing $(basename "$file")"
  export AEQ_FILE="$(cd "$(dirname "$file")" && pwd)/$(basename "$file")"
  (cd "$SDK" && mise exec -- pnpm exec vitest run --config "$tmp/config.mts" --disableConsoleIntercept)
done
