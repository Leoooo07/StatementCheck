#!/usr/bin/env bash
# Run with bash scripts/test-publish.sh. No network or GitHub credentials needed.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
cd "$work"
cp "$root/$(grep '^file=' "$root/scripts/publish.sh" | cut -d= -f2)" .
export GITHUB_REF_NAME=v1.2.3
cat > gh <<'MOCK'
#!/usr/bin/env bash
set -eu
case "$2" in
  list) echo "$GITHUB_REF_NAME" ;;
  view) echo false ;;
  download)
    if [[ "$5" == SHA256SUMS ]]; then
      touch checked
      case "$scenario" in
        missing) exit 1 ;;
        mismatch) echo wrong > "$7/SHA256SUMS"; exit 0 ;;
      esac
    fi
    cp "$5" "$7/" ;;
  *) touch unexpected; exit 1 ;;
esac
MOCK
chmod +x gh
export PATH="$work:$PATH"
for scenario in valid missing mismatch; do
  export scenario
  rm -f checked
  if bash "$root/scripts/publish.sh" >log 2>&1; then result=valid; else result=invalid; fi
  expected=invalid
  if [[ "$scenario" == valid ]]; then expected=valid; fi
  [[ -f checked && ! -f unexpected && "$result" == "$expected" ]] || { cat log; exit 1; }
  echo "Passed retry with $scenario checksum"
done
