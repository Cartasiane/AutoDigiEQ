#!/usr/bin/env bash
# Exports to a caller-supplied directory only. Never changes the SDK module tree.
set -euo pipefail
: "${SDK:?Set SDK to an absolute Digikit checkout path}"
here="$(cd "$(dirname "$0")" && pwd)"
dest="${1:?output directory}"
mkdir -p "$dest"
dest="$(cd "$dest" && pwd)"
shift
pk="$SDK/dist/patchkit/patchkit"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
for file in "$@"; do
  id="$(basename "$file" .dkmod)"
  lib="$tmp/$id"
  mkdir "$lib"
  "$pk" --root "$lib" dkmod import "$(cd "$(dirname "$file")" && pwd)/$(basename "$file")" --dir "$lib"
  src="$lib/autodigieq"
  "$pk" --root "$SDK" gen --manifest "$src/module.toml" --modules tak/autodigieq
  clang -std=c11 -Wall -Werror -O1 -g -fsanitize=address,undefined -fno-sanitize-recover=all \
     -I "$src/src" -I "$src/build/gen" -I "$SDK/sdk/include" "$here/menu.c" -o "$lib/check"
  "$lib/check" "$(awk '/^#define AUTODIGIEQ_DEFAULT / {print $3}' "$src/src/module.c")"
  for device in dn2 dt2; do
    out="$dest/$id-$device.dkm"
    "$pk" --root "$SDK" pack tak/autodigieq --manifest "$src/module.toml" --device "$device" -o "$out"
    "$pk" --root "$SDK" dkm-info "$out" > /dev/null
  done
done
