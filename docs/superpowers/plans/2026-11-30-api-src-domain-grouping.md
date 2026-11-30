# api/src 도메인 묶기 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task.

**Goal:** `api/src`의 기능 모듈 폴더 38개를 도메인 묶음 폴더 6개(`core`, `accounts`, `matching`, `collab`, `money`, `admin`) 아래로 옮긴다. 폴더 위치만 바뀌고 동작·API는 그대로다.

**Spec:** 소유자 결정 `.superpowers/sdd/api-src-domain-grouping/owner-decisions.md`(2026-11-30, 배치 확정). 구조 정리라 새 설계 문서는 없다.

**구현 에이전트:** Sonnet 5.5, effort high. 작업마다 검토 에이전트 하나, 마지막에 opus 전체 검토. 진행 기록: `.superpowers/sdd/2026-11-30-api-src-domain-grouping/progress.md`.

## Global Constraints

- 배치(확정, 바꾸지 않는다):
  - `core/`: common, config, prisma, health, jobs, realtime, uploads, integrations, app-config, notifications, auth
  - `accounts/`: users, creators, stores, principles, visibility
  - `matching/`: discovery, recommendations, store-insights, sns-metrics, blog-import, instagram
  - `collab/`: offers, applications, collaborations, conversations, production, content-drafts, retrospectives, keep, safety
  - `money/`: payments, ledger, settlements, wallet, payout-accounts
  - `admin/`: admin, ops
- `src/` 바로 아래 파일(`main.ts`, `ops-main.ts`, `app.module.ts`, `app.setup.ts`, `openapi.ts`)은 그 자리에 둔다.
- 바꾸지 않는 것: URL 경로(`@Controller` 접두사), Nest 모듈 경계(모듈 클래스·imports·providers·exports), 클래스·함수 이름, 앱 API 클라이언트(`app/packages/cora_api`), `openapi.json`의 경로. 파일 내용은 import 경로와 경로를 적은 글(주석·문서·시험의 경로 문자열)만 바뀐다.
- 옮기기는 `git mv`로 해서 이력이 이어지게 한다. 커밋 diff에서 옮긴 파일은 rename으로 보여야 한다.
- 한 커밋에 한 묶음. 커밋 메시지 `chore: <묶음> 묶음 폴더로 <모듈들>을 옮김` 형태(한국어 conventional commit, 끝에 `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`).
- 커밋마다 `api/`에서 다음이 모두 통과한다(Node 26: 명령마다 `export PATH=$HOME/.nvm/versions/node/v26.13.1/bin:$PATH`):
  - `yarn build`
  - `yarn jest`(단위 시험 전체)
  - `yarn tsc --noEmit -p tsconfig.json`(spec·test·seed·scripts 포함 타입 검사)
  - `yarn eslint "{src,test,seed,scripts}/**/*.ts"`(`--fix` 없이. 기준선보다 오류가 늘지 않는다. import 줄 길이가 바뀌면 바뀐 파일만 `yarn prettier --write`로 맞춘다)
- DB 시험(`test:db`, `test:e2e`)은 작업마다 돌리지 않는다. 맨 끝에 조율 세션 허락을 받고 한 번씩 돌린다. 개발 DB 쓰기·마이그레이션 없음.
- `api/.env`, `app/config/dev.json`은 읽지 않는다.

## 작업마다 같은 할 일

1. `git mv api/src/<모듈> api/src/<묶음>/<모듈>`(묶음의 모든 모듈).
2. 상대 import를 고친다. 옮긴 파일 안의 import, 옮긴 파일을 가리키는 다른 모든 파일(`src`, `test`, `test/db`, `test/helpers`, `seed`, `scripts`)의 import, `jest.mock('<경로>')`·`import()`·`require()`의 경로까지. 손으로 하지 말고 scratchpad의 일회용 코드모드(옛 위치 → 새 위치 대응표로 상대 경로를 다시 계산)를 쓰고, 코드모드는 커밋하지 않는다.
3. 경로를 문자열로 적은 곳을 고친다. 특히 `src/collab/keep/ending-sites.spec.ts`(옮기기 전 `src/keep/ending-sites.spec.ts`)는 `__dirname` 기준 `SRC`, `join('src', 'keep')` 거르기, 기대 파일 목록(`collaborations/…`, `settlements/…`, `ops/…`, `offers/…`)과 `DELEGATES` 열쇠가 모두 경로라 묶음이 옮겨질 때마다 맞춘다. 이 시험이 뜻하는 검사(모든 `src` 파일을 훑음)는 줄지 않아야 한다.
4. 설정·스크립트: `app.module.ts`·`main.ts`·`ops-main.ts`·`openapi.ts`·`app.setup.ts`의 import, `package.json`(jest `roots`/`collectCoverageFrom`, 스크립트), `test/jest-e2e.json`·`test/jest-db.json`, `nest-cli.json`, `tsconfig*.json`, `eslint.config.mjs`, `admin-web/`, `seed/`가 옮긴 모듈 경로를 직접 가리키면 고친다. 안 가리키면 손대지 않는다.
5. 경로를 적은 주석·문서: `api/` 안의 주석과 `app/`의 Dart 주석에서 `api/src/<모듈>`을 `api/src/<묶음>/<모듈>`로 고친다(주석만, 코드 동작 변화 없음). `docs/`와 `.superpowers/`의 지난 기록은 고치지 않는다.
6. 위 검증 넷을 돌려 실제 출력을 보고서에 남기고 커밋한다.

## Task 1: core 묶음

`common, config, prisma, health, jobs, realtime, uploads, integrations, app-config, notifications, auth` → `api/src/core/`.

- [ ] 옮기기 → import·경로 고치기 → 검증 넷 → 커밋 `chore: core 묶음 폴더로 공통 기반 모듈을 옮김`

## Task 2: accounts 묶음

`users, creators, stores, principles, visibility` → `api/src/accounts/`.

- [ ] 옮기기 → import·경로 고치기 → 검증 넷 → 커밋 `chore: accounts 묶음 폴더로 계정 모듈을 옮김`

## Task 3: matching 묶음

`discovery, recommendations, store-insights, sns-metrics, blog-import, instagram` → `api/src/matching/`.

- [ ] 옮기기 → import·경로 고치기 → 검증 넷 → 커밋 `chore: matching 묶음 폴더로 탐색·매칭 모듈을 옮김`

## Task 4: collab 묶음

`offers, applications, collaborations, conversations, production, content-drafts, retrospectives, keep, safety` → `api/src/collab/`.

- [ ] 옮기기 → import·경로 고치기(`ending-sites.spec.ts`가 이 묶음으로 들어간다) → 검증 넷 → 커밋 `chore: collab 묶음 폴더로 협업 모듈을 옮김`

## Task 5: money 묶음

`payments, ledger, settlements, wallet, payout-accounts` → `api/src/money/`.

- [ ] 옮기기 → import·경로 고치기 → 검증 넷 → 커밋 `chore: money 묶음 폴더로 돈 모듈을 옮김`

## Task 6: admin 묶음

`admin, ops` → `api/src/admin/`. 주의: `api/src/admin`은 이미 모듈 폴더라 이름이 겹친다. `api/src/admin/admin/`(관리자 모듈)과 `api/src/admin/ops/`가 되게 한다(먼저 `src/admin`을 임시 이름으로 옮긴 뒤 `src/admin/admin`으로).

- [ ] 옮기기 → import·경로 고치기 → 검증 넷 → 커밋 `chore: admin 묶음 폴더로 관리자·운영 모듈을 옮김`
- [ ] 끝 확인: `ls api/src`가 묶음 폴더 6개와 바로 아래 파일 5개만 보인다.

## Task 7: 마무리 확인 (조율 세션)

- [ ] `yarn openapi:export`로 `openapi.json`을 다시 만들고 기준선(옮기기 전 `openapi.json`)과 경로 목록 차이가 0인지, 파일 전체 diff가 비는지 본다. 바뀌면 커밋하지 않고 원인을 찾는다.
- [ ] 빌드 산출물 진입점 `dist/main.js`, `dist/ops-main.js`가 그대로 있는지 본다(`start:prod`, `ops` 스크립트가 가리킨다).
- [ ] 조율 세션 허락 뒤 `yarn test:db`, `yarn test:e2e`를 한 번씩(realtime 시험은 Docker redis 필요).
- [ ] opus 전체 검토 → Ready.
