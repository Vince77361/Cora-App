# PR 자동 merge

- 상태: **파일은 만들었다.** 저장소 설정 없이도 돈다. 다만 지금은 CI가 main에서 늘 실패해서(아래 3장) 실제로 합쳐지는 PR은 없다.
- 파일: `.github/workflows/auto-merge.yml`(언제 도는지), `scripts/auto-merge-pr.sh`(합칠지 판단), `scripts/auto-merge-pr.test.sh`(가짜 gh로 판단 확인).

## 1. 하는 일

PR의 CI(`ci.yml`)가 전부 초록이면 그 PR을 `main`에 squash로 합친다.

| 언제 | 무엇을 본다 |
|---|---|
| PR의 CI가 끝날 때(`workflow_run`) | 그 커밋을 머리로 둔 열린 PR |
| 초안 PR이 Ready for review가 될 때 | 그 PR 머리 커밋의 CI가 이미 초록인지 |
| `no-auto-merge` 라벨이 빠질 때 | 위와 같다 |

합치지 않는 경우(실패로 치지 않고 로그에 이유만 남긴다):

- 포크에서 온 PR. 공개 저장소라 누구나 PR을 열 수 있고, 포크 PR에서는 `api-db`가 건너뛰어져 CI가 "성공"으로 끝나기 때문이다.
- 초안 PR.
- `no-auto-merge` 라벨이 붙은 PR. 손으로 합치고 싶은 PR에 붙인다.
- CI가 돈 뒤에 새 커밋이 올라온 PR. 새 커밋의 CI가 끝나면 다시 확인한다.
- 그 커밋의 가장 최근 CI가 아직 돌고 있거나 실패한 PR.
- `main`이 아닌 브랜치로 가는 PR.

합칠 때 확인한 커밋 SHA를 같이 보내서, 그 사이에 push가 끼면 GitHub가 거절한다. 충돌 등으로 거절되면 경고만 남긴다.

GitHub의 "Allow auto-merge" 기능을 쓰지 않은 이유: 그 기능은 보호 규칙의 필수 검사가 있어야 CI를 기다린다. 지금 `main`에는 보호 규칙이 없어서, 켜면 CI를 기다리지 않고 바로 합쳐진다.

## 2. 소유자가 할 일

필수는 없다. 아래는 선택이다.

1. **`AUTO_MERGE_TOKEN` 비밀값(권장).** 기본 `GITHUB_TOKEN`으로 합치면 GitHub가 그 push로 새 워크플로를 깨우지 않는다. 그래서 합친 뒤 `main`의 CI와 스테이징 배포(`deploy.yml`)가 돌지 않는다. 또 `GITHUB_TOKEN`은 `.github/workflows/` 파일을 바꾸는 PR을 합칠 수 없다(그런 PR은 경고를 남기고 손으로 합쳐야 한다).
   - Fine-grained personal access token, 저장소는 `Cora-App` 하나, 권한 `Contents: Read and write`, `Pull requests: Read and write`, 워크플로 파일 PR도 합치려면 `Workflows: Read and write`.
   - Settings → Secrets and variables → Actions → `AUTO_MERGE_TOKEN`.
2. **Settings → General → Pull Requests → "Automatically delete head branches"**: 합친 브랜치를 지우고 싶으면 켠다. 이 워크플로는 브랜치를 지우지 않는다.
3. 끄고 싶으면 Actions 탭에서 `Auto-merge` 워크플로를 Disable workflow 한다. PR 하나만 빼려면 `no-auto-merge` 라벨을 붙인다.

## 3. 지금 CI 상태가 미치는 영향

2026-12-13 기준 `main`의 CI는 6개 작업 중 2개가 실패한다. 같은 실패가 PR에서도 나므로, 이 둘이 풀리기 전에는 어떤 PR도 자동으로 합쳐지지 않는다.

- `api-db`: `Check the test schema is cora_ci` 단계에서 멈춘다. `TEST_DIRECT_URL` 비밀값이 없거나 `schema=cora_ci`를 담고 있지 않다. `docs/launch/ci.md` 2~4장(소유자 준비)을 하면 풀린다.
- `supply-chain`: `yarn audit`의 높음 취약점(`docs/launch/ci.md` 6장). 의존성을 올려야 풀린다.

## 4. 확인한 것

- `bash scripts/auto-merge-pr.test.sh`: 초록 PR 합침, 빨강·진행 중·CI 없음·포크·초안·라벨·새 커밋·열린 PR 없음은 건너뜀, 합치기 거절은 경고만(11건 통과).
- 판단 스크립트가 부르는 두 조회(`actions/workflows/ci.yml/runs?head_sha=…`, `pulls?head=…`)를 실제 저장소에 읽기로 돌려 jq 식이 실제 응답에 맞는 것을 봤다.
- 실제 Actions 실행은 이 PR이 `main`에 들어간 뒤 첫 PR에서 확인한다(`workflow_run`은 기본 브랜치의 워크플로 파일로만 돈다).
