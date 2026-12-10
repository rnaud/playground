#!/bin/sh
# run.sh <out> <prompt> [refs...] [--aspect A]: expands $STYLE in the prompt, then calls Nano Banana 3
cd "$(dirname "$0")/.."
out=$1; p=$2; shift 2
tmp=$(mktemp); awk -v s="$(cat art/prompts/${STYLEFILE:-style.txt})" '{gsub(/\$STYLE/, s)}1' "$p" > "$tmp"
node tools/gen.mjs "$out" "$tmp" "$@"; r=$?; rm -f "$tmp"; exit $r
