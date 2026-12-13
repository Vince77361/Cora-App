#!/usr/bin/env bash
# scripts/auto-merge-pr.sh의 판단을 가짜 gh로 확인한다. GitHub에 붙지 않는다. 필요: bash, jq.
# 쓰는 법: bash scripts/auto-merge-pr.test.sh
set -u
S="$(cd "$(dirname "$0")" && pwd)/auto-merge-pr.sh"
bin="$(mktemp -d)"
trap 'rm -rf "$bin"' EXIT
# 가짜 gh: 호출을 기록하고, 고정 JSON에 --jq 식을 적용한다(gh --jq처럼 문자열을 따옴표 없이 낸다).
cat > "$bin/gh" <<'FAKE'
#!/usr/bin/env bash
# 가짜 gh: 호출을 기록하고 고정 JSON에 --jq를 적용한다.
echo "$*" >> "$FAKE_DIR/calls.log"
method=GET; path=""; jqexpr=""
while [ $# -gt 0 ]; do
  case "$1" in
    api) ;;
    -X) method="$2"; shift ;;
    --jq) jqexpr="$2"; shift ;;
    -f) ;;
    repos/*) path="$1" ;;
    *=*) ;;
    *) path="$1" ;;
  esac
  shift
done
if [ "$method" = PUT ]; then
  [ -f "$FAKE_DIR/merge_fail" ] && { echo "409 conflict" >&2; exit 1; }
  echo "Pull Request successfully merged"; exit 0
fi
case "$path" in
  *actions/workflows*) f="$FAKE_DIR/runs.json" ;;
  *pulls\?*) f="$FAKE_DIR/pulls.json" ;;
  *) echo "unexpected $path" >&2; exit 3 ;;
esac
jq -r "$jqexpr" "$f"
FAKE
chmod +x "$bin/gh"
pass=0; fail=0
pr() { # number sha repo draft labels(json)
  echo "{\"number\":$1,\"head\":{\"sha\":\"$2\",\"repo\":{\"full_name\":\"$3\"}},\"draft\":$4,\"labels\":$5}"; }
runcase() { # name expect_merge(yes/no) runs_json pulls_json [head_repo] [merge_fail]
  name="$1"; exp="$2"; FAKE_DIR="$(mktemp -d "$bin/case.XXXX")"; export FAKE_DIR
  echo "$3" > $FAKE_DIR/runs.json; echo "$4" > $FAKE_DIR/pulls.json
  [ "${6:-}" = fail ] && touch $FAKE_DIR/merge_fail
  out=$(PATH="$bin:$PATH" REPO=o/r HEAD_SHA=abc1234567 HEAD_BRANCH=feat HEAD_REPO="${5:-o/r}" bash "$S" 2>&1); code=$?
  merged=no; grep -q "PUT" $FAKE_DIR/calls.log 2>/dev/null && merged=yes
  if [ "$merged" = "$exp" ] && [ $code = 0 ]; then pass=$((pass+1)); echo "ok   $name"; else fail=$((fail+1)); echo "FAIL $name (merged=$merged code=$code)"; echo "$out"; fi
}
GREEN='{"workflow_runs":[{"status":"completed","conclusion":"success"}]}'
RED='{"workflow_runs":[{"status":"completed","conclusion":"failure"}]}'
RUN='{"workflow_runs":[{"status":"in_progress","conclusion":null}]}'
NONE='{"workflow_runs":[]}'
runcase "green PR merges" yes "$GREEN" "[$(pr 5 abc1234567 o/r false '[]')]"
runcase "red CI skips" no "$RED" "[$(pr 5 abc1234567 o/r false '[]')]"
runcase "running CI skips" no "$RUN" "[$(pr 5 abc1234567 o/r false '[]')]"
runcase "no CI run skips" no "$NONE" "[$(pr 5 abc1234567 o/r false '[]')]"
runcase "fork head repo skips" no "$GREEN" "[$(pr 5 abc1234567 x/r false '[]')]" x/r
runcase "draft skips" no "$GREEN" "[$(pr 5 abc1234567 o/r true '[]')]"
runcase "label skips" no "$GREEN" "[$(pr 5 abc1234567 o/r false '[{"name":"no-auto-merge"}]')]"
runcase "other label merges" yes "$GREEN" "[$(pr 5 abc1234567 o/r false '[{"name":"bug"}]')]"
runcase "new head commit skips" no "$GREEN" "[$(pr 5 def9999999 o/r false '[]')]"
runcase "no open PR skips" no "$GREEN" "[]"
runcase "merge refused only warns" yes "$GREEN" "[$(pr 5 abc1234567 o/r false '[]')]" o/r fail
echo "pass=$pass fail=$fail"; [ $fail = 0 ]
