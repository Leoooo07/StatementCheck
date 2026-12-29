#!/usr/bin/env bash
# Never overwrite an existing download. Keep the previous Latest until verification.
set -euo pipefail
file=StatementCheck.html
tag=${GITHUB_REF_NAME:?}
[[ "$tag" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || exit 2
sha256sum "$file" > SHA256SUMS
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
check_asset() {
  gh release download "$tag" --pattern "$file" --dir "$tmp"
  cmp "$file" "$tmp/$file"
}
tags=$(gh release list --limit 1000 --json tagName --jq '.[].tagName')
if grep -Fxq "$tag" <<< "$tags"; then
  check_asset
  if [[ $(gh release view "$tag" --json isDraft --jq .isDraft) != false ]]; then
    echo "Draft exists. Review it before publication." >&2
    exit 1
  fi
  echo "Existing published HTML matches. Skipping duplicate release."
  exit 0
fi
previous=$(gh release list --limit 1000 --json tagName,isLatest --jq '.[]|select(.isLatest)|.tagName')
gh release create "$tag" "$file" SHA256SUMS --verify-tag --generate-notes --latest=false
check_asset
gh release download "$tag" --pattern SHA256SUMS --dir "$tmp"
cmp SHA256SUMS "$tmp/SHA256SUMS"
if [[ -n "$previous" && $(printf '%s\n' "$tag" "$previous" | sort -V | tail -1) != "$tag" ]]; then
  echo 'Older version verified. Keeping newer Latest.'
  exit 0
fi
gh release edit "$tag" --latest
# Restore the previous Latest pointer only if this run still owns it.
if ! gh release download --pattern "$file" --dir "$tmp/latest" || ! cmp "$file" "$tmp/latest/$file"; then
  if [[ -n "$previous" && $(gh release view --json tagName --jq .tagName) == "$tag" ]]; then
    gh release edit "$previous" --latest
  fi
  exit 1
fi
