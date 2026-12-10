#!/usr/bin/env bash
# Pre-commit guard for a PUBLIC repository (section 18).
# Blocks: real medical samples, signing material, archives (which may hold real data),
# and any commit made with the wrong git identity.
set -euo pipefail

fail=0
staged=$(git diff --cached --name-only --diff-filter=ACMR)

while IFS= read -r f; do
  [ -z "$f" ] && continue
  case "$f" in
    private-samples/*)
      echo "✖ Blocked: '$f' is under private-samples/ (real medical data must never be committed)."
      fail=1
      ;;
    *.keystore | *.jks | *.p12 | *.mobileprovision | *.p8 | *.pem)
      echo "✖ Blocked: '$f' looks like signing material or a private key."
      fail=1
      ;;
    *.apk | *.aab | *.ipa)
      echo "✖ Blocked: '$f' is a built release artifact; artifacts are never committed."
      fail=1
      ;;
    *.zip)
      echo "✖ Blocked: '$f' is an archive; backups contain real medical data."
      fail=1
      ;;
  esac
done <<<"$staged"

# Local denylist (Phase 7, A1). `private-samples/.denylist` is git-ignored and holds one term per
# line: a real name, lab, doctor, filename stem or date that must never appear in a tracked file.
# It does not exist on a fresh clone, which is why the whole block is guarded by -f. The message
# prints the line number, never the term, so the guard cannot become the leak.
denylist="private-samples/.denylist"
if [ -f "$denylist" ]; then
  # `denylist-allow` is the one documented exception (ADR-086): a staged line carrying that marker
  # is skipped, so the owner's own name may appear in the About credit and nowhere else.
  added=$(git diff --cached -U0 --text -- . ':(exclude)private-samples' \
    | grep -E '^\+' | grep -vE '^\+\+\+' \
    | grep -vF 'denylist-allow' || true)
  number=0
  while IFS= read -r raw || [ -n "$raw" ]; do
    number=$((number + 1))
    term=$(printf '%s' "$raw" | tr -d '\r' | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//')
    case "$term" in '' | '#'*) continue ;; esac
    if printf '%s' "$added" | grep -qiF -- "$term"; then
      echo "✖ Blocked: the staged changes contain term #$number from $denylist."
      echo "  Real sample identifiers must never be committed (AGENTS.md, 'Privacy of real samples')."
      fail=1
    fi
  done <"$denylist"
fi

email=$(git config --get user.email || true)
if [ "$email" != "ashishd751@gmail.com" ]; then
  echo "✖ Blocked: git user.email is '${email:-<unset>}'."
  echo "  This repository must commit as ashishd751@gmail.com (see docs/DECISIONS.md)."
  echo "  Fix: git config --local user.email ashishd751@gmail.com"
  fail=1
fi

exit "$fail"
