#!/usr/bin/env bash
# CI가 초록인 PR을 main에 자동으로 합친다(.github/workflows/auto-merge.yml이 부른다). 설명: docs/launch/auto-merge.md
#
# 입력(환경변수):
#   GH_TOKEN     PR을 합칠 토큰(gh가 읽는다)
#   REPO         owner/name
#   HEAD_SHA     CI가 돈 커밋. PR의 지금 머리가 이 커밋일 때만 합친다
#   HEAD_BRANCH  PR 브랜치 이름
#   HEAD_REPO    PR 브랜치가 있는 저장소(owner/name)
#   BASE_BRANCH  합칠 대상(기본 main)
#   CI_WORKFLOW  초록인지 볼 워크플로 파일(기본 ci.yml)
#   SKIP_LABEL   이 라벨이 붙은 PR은 합치지 않는다(기본 no-auto-merge)
#   MERGE_METHOD squash | merge | rebase(기본 squash)
#
# 합치지 않는 경우는 실패가 아니라 이유를 남기고 0으로 끝난다. 합치기 요청 자체가 거절되면(충돌 등) 경고만 남긴다.
set -euo pipefail

: "${REPO:?}" "${HEAD_SHA:?}" "${HEAD_BRANCH:?}" "${HEAD_REPO:?}"
BASE_BRANCH="${BASE_BRANCH:-main}"
CI_WORKFLOW="${CI_WORKFLOW:-ci.yml}"
SKIP_LABEL="${SKIP_LABEL:-no-auto-merge}"
MERGE_METHOD="${MERGE_METHOD:-squash}"

skip() {
  echo "자동 merge 안 함: $*"
  exit 0
}

# 공개 저장소라 누구나 포크에서 PR을 열 수 있다. 쓰기 권한이 있는 사람만 브랜치를 만들 수 있는 이 저장소의 PR만 합친다.
# 포크 PR에서는 api-db가 건너뛰어져 CI가 "성공"으로 끝나므로, 이 확인이 없으면 남의 코드가 시험 일부만 거쳐 main에 들어온다.
if [ "$HEAD_REPO" != "$REPO" ]; then
  skip "포크($HEAD_REPO)에서 온 PR이에요."
fi

# 같은 커밋의 CI가 여러 번 돌았을 수 있다(다시 실행 등). 가장 최근 실행이 끝났고 성공일 때만 초록으로 본다.
ci="$(gh api "repos/$REPO/actions/workflows/$CI_WORKFLOW/runs?head_sha=$HEAD_SHA&event=pull_request&per_page=1" \
  --jq '.workflow_runs[0] // {} | [.status // "", .conclusion // ""] | @tsv')"
ci_status="${ci%%$'\t'*}"
ci_conclusion="${ci#*$'\t'}"
if [ "$ci_status" != "completed" ] || [ "$ci_conclusion" != "success" ]; then
  skip "커밋 ${HEAD_SHA:0:7}의 CI가 초록이 아니에요(status='$ci_status', conclusion='$ci_conclusion')."
fi

owner="${REPO%%/*}"
prs="$(gh api "repos/$REPO/pulls?state=open&head=$owner:$HEAD_BRANCH&base=$BASE_BRANCH&per_page=100" \
  --jq ".[] | [.number, .head.sha, .head.repo.full_name, .draft, ([.labels[].name] | index(\"$SKIP_LABEL\") != null)] | @tsv")"

if [ -z "$prs" ]; then
  skip "$HEAD_BRANCH → $BASE_BRANCH 로 열린 PR이 없어요."
fi

while IFS=$'\t' read -r number sha head_repo draft labeled; do
  if [ "$head_repo" != "$REPO" ]; then
    echo "PR #$number: 포크에서 와서 건너뛰어요."
    continue
  fi
  # CI가 돈 뒤에 새 커밋이 올라왔으면 그 커밋의 CI를 기다린다(그 CI가 끝나면 이 워크플로가 다시 돈다).
  if [ "$sha" != "$HEAD_SHA" ]; then
    echo "PR #$number: 머리 커밋이 ${sha:0:7}로 바뀌어 건너뛰어요."
    continue
  fi
  if [ "$draft" = "true" ]; then
    echo "PR #$number: 초안이라 건너뛰어요. Ready for review로 바꾸면 다시 확인해요."
    continue
  fi
  if [ "$labeled" = "true" ]; then
    echo "PR #$number: '$SKIP_LABEL' 라벨이 있어 건너뛰어요."
    continue
  fi
  # sha를 함께 보내 GitHub가 "확인한 그 커밋"일 때만 합치게 한다. 사이에 push가 끼면 409로 거절된다.
  if gh api -X PUT "repos/$REPO/pulls/$number/merge" \
      -f merge_method="$MERGE_METHOD" -f sha="$HEAD_SHA" --jq '.message'; then
    echo "PR #$number: $MERGE_METHOD 로 $BASE_BRANCH 에 합쳤어요."
  else
    echo "::warning::PR #$number 를 합치지 못했어요(충돌이나 보호 규칙일 수 있어요). PR 화면을 확인하세요."
  fi
done <<< "$prs"
