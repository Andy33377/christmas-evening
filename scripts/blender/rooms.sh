#!/usr/bin/env bash
# Помещения церкви: npm run rooms:build -- ground cellar (без имён — все). --quick и --check передаются в Blender
set -euo pipefail
cd "$(dirname "$0")/../.."
flags=() parts=()
for a in "$@"; do if [[ $a == --* ]]; then flags+=("$a"); else parts+=("$a"); fi; done
[[ ${#parts[@]} -gt 0 ]] || parts=(entry annex ground cellar classes yard back attic garden)
npx tsx scripts/blender/export-layout.mts
for p in "${parts[@]}"; do
  "${BLENDER_PYTHON:-python3}" "scripts/blender/rooms_$p.py" ${flags[@]+"${flags[@]}"}
  [[ " ${flags[*]-} " == *" --check "* ]] || npx tsx scripts/blender/compress.mts "rooms_$p"
done
