#!/bin/sh
set -eu
size=${1:-E2B}
case "$size" in E2B|E4B) ;; *) echo "Expected E2B or E4B" >&2; exit 1;; esac
dir=${2:-run-$size}
test -s "$dir/merged_model/config.json" || { echo "Merge the adapter into a clean full precision checkpoint first."; exit 1; }
test ! -e "$dir/litert_out" || { echo "Output exists. Choose a new directory."; exit 1; }
litert-torch export_hf \
 --model="$dir/merged_model" \
 --output_dir="$dir/litert_out" \
 --externalize_embedder \
 --jinja_chat_template_override="litert-community/gemma-4-$size-it-litert-lm"
