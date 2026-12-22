#!/usr/bin/env bash
# Run from an SDK with DN2 1.12 firmware, current dist/daemons.json and pnpm dependencies.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
: "${SDK:?Set SDK to an absolute Digikit checkout path}"
: "${AEQ_SERVICES:?Set AEQ_SERVICES to the directory containing the port and FX service}"
: "${AEQ_DKM:?Set AEQ_DKM to the absolute package path}"
: "${AEQ_ARTIFACTS:?Set AEQ_ARTIFACTS to a fresh output directory}"
mkdir -p "$AEQ_ARTIFACTS"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
export AEQ_ROOT="$(cd "$here/.." && pwd)"
cd "$SDK"
mkdir "$tmp/node_modules"
ln -s "$SDK/node_modules/vitest" "$tmp/node_modules/vitest"
if [[ "${AEQ_CHECK:-panel}" == transfer ]]; then
  : "${AEQ_PROFILE:?Set AEQ_PROFILE to the matching profile JSON}"
fi
case "${AEQ_CHECK:-panel}" in
  panel|master|transfer) cp "$here/${AEQ_CHECK:-panel}.test.ts" "$tmp/panel.test.ts" ;;
  *) echo 'Unknown emulator test' >&2; exit 1 ;;
esac
cat > "$tmp/panel.config.mts" <<CONFIG
import base from '$SDK/tests/regression/vitest.config.ts';
import { defineConfig } from 'vitest/config';
export default defineConfig({
  root: '$tmp', cacheDir: '$tmp/vite-cache', resolve: base.resolve,
  test: { setupFiles: ['$SDK/tests/regression/setup-temp.ts'], include: ['panel.test.ts'],
    maxWorkers: 1, testTimeout: 600000, hookTimeout: 120000 }
});
CONFIG
mise exec -- node tools/nx/daemon-env.mjs -- pnpm exec vitest run --disableConsoleIntercept --config "$tmp/panel.config.mts"
