#!/bin/bash
# API 키 노출 검사 (PRD 8.7). 실제 키는 grk_ 뒤에 긴 문자열이 붙는다.
set -u
cd "$(dirname "$0")/.." || exit 1
PATTERN='grk_[A-Za-z0-9_-]{8,}'
fail=0

if grep -rnE "$PATTERN" --exclude-dir=node_modules --exclude-dir=.git --exclude=.dev.vars . 2>/dev/null; then
  echo "check-secrets: FAIL — 작업 파일에서 키 형태 문자열 발견"
  fail=1
fi
if [ -d dist ] && grep -rnE "$PATTERN" dist 2>/dev/null; then
  echo "check-secrets: FAIL — dist에서 키 형태 문자열 발견"
  fail=1
fi
if [ -d data ] && grep -rnE "$PATTERN" data 2>/dev/null; then
  echo "check-secrets: FAIL — data에서 키 형태 문자열 발견"
  fail=1
fi

if [ "$fail" -eq 0 ]; then
  echo "check-secrets: 통과 (키 형태 문자열 0건; .dev.vars는 검사 대상에서 제외)"
fi
exit "$fail"
