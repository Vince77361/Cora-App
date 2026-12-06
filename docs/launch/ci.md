# CI(GitHub Actions) 설명과 켜는 절차

- 상태: **파일은 만들었고, 켜는 일은 대기: 소유자 준비.** 워크플로(`.github/workflows/ci.yml`)와 `yarn lint:check`는 커밋됐다. 아래 4장 Step 0~2(저장소 비밀값, 원격 DB에 `cora_ci` 스키마 만들기, push해서 초록 확인)는 아직 하지 않았다. 원격에 영향을 주는 일이라 소유자 확인이 필요하다.
- 이 문서에는 비밀값을 적지 않는다. 이름만 적는다.

## 1. 작업표

`main`으로의 `push`, 모든 `pull_request`, 손으로 켜는 `workflow_dispatch`에서 돈다. 다른 브랜치에 push해도 PR을 열기 전에는 돌지 않는다(같은 커밋이 push와 PR로 두 번 도는 것을 막아, 이미 `53100`이 잦은 원격 개발 DB 부하를 줄이려는 것이다). 권한은 최상위에서 `contents: read`로 낮췄다.

| 작업 | 하는 일 | 쓰는 비밀값 |
|---|---|---|
| `api` | Node는 `.nvmrc`(26), `yarn install --frozen-lockfile`, `yarn lint:check`, `yarn test`, `yarn build` | 없음 |
| `api-db` | Redis 서비스를 띄우고 `yarn test:e2e`, `yarn test:db`. 개발 DB의 `cora_ci` 스키마를 쓴다 | 2장 |
| `image` | 서버 이미지(`api/Dockerfile`)를 밀지 않고 빌드한 뒤 `scripts/check-image.sh`로 내용 확인: 비루트, `.env`·`seed`·`test` 없음, 네트워크 없이 `prisma` 동작. 설명: `docs/launch/deploy.md` 3장 | 없음 |
| `app` | Flutter `3.44.5` 고정, `flutter analyze`, `flutter test` | 없음 |
| `api-contract` | `./scripts/gen-api.sh` 뒤 생성물(`api/openapi.json`, `app/packages/cora_api`)이 커밋된 것과 같은지 확인 | 없음 |
| `supply-chain` | 서버 운영 의존성 취약점 검사(높음 이상이면 실패), gitleaks 비밀값 검사 | 없음(`GITHUB_TOKEN`은 자동) |

- `yarn lint`는 `--fix`로 파일을 고친다. CI는 고치지 않고 알리기만 하는 `yarn lint:check`를 쓴다(같은 대상 `{src,apps,libs,test,seed,scripts}/**/*.ts`).
- `api-db`의 비밀값은 job 전체가 아니라 쓰는 단계에만 준다: 스키마 확인과 `yarn test:e2e`에는 `TEST_DIRECT_URL`, `yarn test:db`에는 `TEST_DIRECT_URL`과 `SUPABASE_*`. `yarn install --frozen-lockfile`의 서드파티 `postinstall`(prisma generate 등)이 RLS를 우회하는 `service_role` 키를 볼 수 없게 하려는 것이다. e2e는 `SUPABASE_URL`을 가짜로 덮어쓰고 키를 읽지 않으므로 e2e 단계에는 `SUPABASE_*`를 주지 않는다.
- `api-db`는 포크에서 온 PR에서는 건너뛴다. 포크 PR에는 GitHub가 비밀값을 주지 않는다.
- `api-db`에는 `concurrency: cora-ci-db`, `cancel-in-progress: false`가 있다. 두 실행이 같은 스키마의 표를 동시에 비우면 서로의 시험이 깨지고, 실행 도중에 끊으면 `TRUNCATE`를 보낸 세션이 락을 쥔 채 남을 수 있어서다. 새 실행은 앞 실행이 끝나기를 기다린다.
- `api-db`는 시작할 때 `TEST_DIRECT_URL` 비밀값에 `schema=cora_ci`가 들어 있는지 본다(값은 출력하지 않는다). 실수로 로컬용 `cora_test`를 넣으면 로컬 실행과 서로의 표를 비우므로 거기서 멈춘다.
- `api-db`의 Redis는 `redis:7-alpine`(`docker-compose.yml`과 같은 이미지)을 서비스 컨테이너로 띄운다. realtime e2e가 서버 여러 대 시험에서 Redis 어댑터를 쓰기 때문이다.

## 2. GitHub 저장소 비밀값 (Settings → Secrets and variables → Actions)

값은 소유자가 넣는다. 이름은 `api/.env.example`의 이름과 같다.

| 이름 | 값 | 비고 |
|---|---|---|
| `TEST_DIRECT_URL` | 개발 DB 세션 풀러(포트 5432) 주소에 **`?schema=cora_ci`**. 로컬 `api/.env`의 `TEST_DIRECT_URL`에서 `schema=cora_test`만 `cora_ci`로 바꾼 값 | `scripts/with-test-db.js`가 이 값을 `DATABASE_URL`·`DIRECT_URL`로 옮긴다. `public`이거나 6543(트랜잭션 풀러)이면 거부한다 |
| `SUPABASE_URL` | 개발 Supabase 프로젝트 URL | `yarn test:db`의 `storage.db-spec`이 개발 `drafts` 버킷을 실제로 부른다. e2e는 이 값을 가짜 주소로 덮어쓴다 |
| `SUPABASE_SERVICE_ROLE_KEY` | 개발 Supabase의 service_role 키 | 같은 시험이 쓴다. 모든 RLS를 우회하는 키다. 6장 참고 |

- `TEST_DATABASE_URL`은 만들지 않는다. `.env.example`에도 "계약상 남겨 두는 키, 테스트는 이 값을 쓰지 않는다"고 적혀 있고, 코드 어디서도 읽지 않는다(`src`, `test`, `scripts`, `seed`, `prisma`를 검색했다). 쓰지 않는 비밀값을 CI에 두지 않는다.
- e2e가 읽는 나머지(`NODE_ENV`, 어댑터 값 `*_ADAPTER=fake`, 웹훅 비밀, 약관 버전 등)는 `api/test/setup-env.ts`가 시험용 값으로 고정한다. 비밀값이 아니라서 CI 비밀값에 넣지 않는다.
- `REDIS_URL`은 워크플로에 직접 적었다(`redis://127.0.0.1:6379`, 비밀 아님).
- gitleaks는 개인 계정 저장소에서는 라이선스 키가 필요 없다. **저장소를 조직 계정으로 옮기면** `GITLEAKS_LICENSE` 비밀값(gitleaks.io의 무료 키)이 필요하고, 없으면 그 작업이 실패한다.

## 3. `cora_ci` 스키마

- 개발 Supabase DB 안의 스키마 하나다. 로컬 자동 테스트가 쓰는 `cora_test`와 이름만 다르고 모양은 같다(`prisma migrate deploy`가 같은 마이그레이션을 적용한다).
- 왜 따로 두나: 시험은 매 테스트 전에 그 스키마의 모든 표를 `TRUNCATE`한다. 로컬 실행과 CI가 같은 `cora_test`를 쓰면 한쪽이 도는 동안 다른 쪽의 데이터가 사라진다. 스키마를 나누면 서로 건드리지 않는다.
- 만드는 방법: `scripts/with-test-db.js`가 `prisma migrate deploy`를 먼저 돌리고, 스키마가 없으면 Prisma가 만든다. 그래서 4장 Step 1의 명령 한 번이면 생긴다.
- 안전장치: `with-test-db.js`는 스키마가 없거나 `public`이면 마이그레이션 전에 거부한다. 그 밖의 이름(`cora_test`, `cora_ci`)은 같은 규칙으로 통과한다. `truncateTestDb`도 현재 스키마가 URL의 `schema`와 같을 때만 표를 비운다.
- 지울 때: 소유자 확인 후 개발 DB에서 `DROP SCHEMA cora_ci CASCADE`. 되돌릴 수 없다.

## 4. 켜는 절차 (모두 대기)

### Step 0. 소유자 준비 확인 (대기)

1. 개발 DB 디스크 여유를 먼저 본다. 개발 DB는 `53100 No space left on device`가 여러 번 났다. CI는 같은 디스크에 마이그레이션과 `TRUNCATE`·`INSERT` 부하를 더한다(`main` push와 PR마다 e2e와 db 묶음 전체). 여유가 부족하면 `api-db`를 켜지 않거나 DB를 먼저 키운다.
2. GitHub Actions 사용 한도(분)를 정한다. 저장소가 공개인지 비공개인지에 따라 무료 한도가 다르다. 6개 작업이 `main` push와 PR마다 돈다(`api-db`가 가장 길다). `on.push`는 이미 `branches: [main]`로 좁혀 두었다.
3. 2장의 비밀값 세 개를 넣는다.
4. **첫 초록 실행에 필요한 push를 허락**한다(Step 2).

### Step 1. 원격 DB에 `cora_ci` 스키마 만들기 (대기, 소유자 확인 후)

로컬에서 `TEST_DIRECT_URL`의 스키마만 바꿔 실행기를 한 번 돌린다. 값은 출력하지 않는다. 원격 개발 DB에 스키마가 생기고 마이그레이션이 들어간다.

```bash
cd api
export PATH=$HOME/.nvm/versions/node/v26.13.1/bin:$PATH
ci_url="$(node -e "require('dotenv').config({quiet:true});try{const u=new URL(process.env.TEST_DIRECT_URL);u.searchParams.set('schema','cora_ci');process.stdout.write(u.toString())}catch{console.error('TEST_DIRECT_URL이 없거나 올바른 주소가 아니에요.');process.exit(1)}")" \
  && TEST_DIRECT_URL="$ci_url" node scripts/with-test-db.js prisma migrate status
unset ci_url
```

- 변환이 `try/catch`로 감싸진 이유: 주소가 잘못됐을 때 `new URL()`의 기본 오류는 입력(비밀번호 포함)을 stderr에 찍는다. 이 명령은 고정 문구만 내고 종료 코드 1로 멈추며, `&&` 때문에 뒤의 실행기는 돌지 않는다.

- 통과 기준: `Datasource "db": ... schema "cora_ci"`가 보이고 `Database schema is up to date!`로 끝난다.
- 같은 셸에서 `yarn test:db`를 한 번 돌려 `cora_ci`로도 시험이 도는지 볼 수도 있다(같은 값을 `TEST_DIRECT_URL`로 넘긴다).
- GitHub 비밀값 `TEST_DIRECT_URL`에는 위 변환 결과(스키마가 `cora_ci`인 값)를 넣는다.

### Step 2. push → 모든 작업 초록 (대기, 소유자 확인)

- push는 원격 작업이므로 소유자 확인 뒤에만 한다.
- 처음에는 `supply-chain`이 **실패할 것이다**(6장의 알려진 취약점 8건). 이건 CI가 제대로 걸러낸 것이다. 의존성을 올리는 별도 작업이 필요하다.
- 처음 `api`·`api-db`는 `.env` 없이 도는 첫 실행이라, 로컬 `.env`에 기대던 값이 있으면 여기서 드러난다. 드러나면 그 값이 시험용 고정값인지(`setup-env.ts`) 비밀값인지 가려 처리한다.

## 5. 액션 고정 SHA와 올리는 법

서드파티 액션은 태그가 아니라 커밋 SHA로 고정했다. 태그는 저장소 주인(또는 탈취한 쪽)이 다른 커밋으로 옮길 수 있다. 2026-12-06에 GitHub API로 최신 릴리스 태그를 읽고 태그가 가리키는 커밋(주석 태그는 한 번 더 풀어서)을 적었다.

| 액션 | 태그 | 커밋 SHA |
|---|---|---|
| `actions/checkout` | v7.0.1 | `3d3c42e5aac5ba805825da76410c181273ba90b1` |
| `actions/setup-node` | v7.2.0 | `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce` |
| `actions/setup-java` | v6.3.0 | `d1374f8ac74474200d16ef8ecee22c7ae7a51880` |
| `subosito/flutter-action` | v2.23.0 | `1a449444c387b1966244ae4d4f8c696479add0b2` |
| `gitleaks/gitleaks-action` | v3.0.0 | `e0c47f4f8be36e29cdc102c57e68cb5cbf0e8d1e` |

확인·갱신 방법(읽기 전용):

```bash
gh api repos/<소유자>/<저장소>/releases/latest --jq .tag_name
gh api repos/<소유자>/<저장소>/git/ref/tags/<태그> --jq '.object.type, .object.sha'
# type이 tag(주석 태그)이면 한 번 더:
gh api repos/<소유자>/<저장소>/git/tags/<위에서 나온 sha> --jq .object.sha
```

- `ci.yml`의 `uses:` 줄은 `@<SHA> # vX.Y.Z` 모양을 지킨다. 올릴 때 두 곳(SHA와 주석)을 함께 고친다.
- 다섯 액션 모두 SHA 고정이다(워크플로를 YAML로 읽어 `@` 뒤가 40자리 16진수인지 확인했다).

## 6. 알아 둘 것

- **취약점 검사(`supply-chain`)**
  - yarn 1의 `yarn audit` 종료 코드는 심각도 비트마스크다: 1 info, 2 low, 4 moderate, 8 high, 16 critical를 더한 값. "0이 아니면 실패"로 쓰면 낮은 등급에도 실패한다.
  - yarn 1.22의 `--level` 옵션은 믿을 수 없다. `--level critical`로 돌려도 높음 취약점이 그대로 나오고 종료 코드도 8이었다. 그래서 옵션을 쓰지 않고 종료 코드의 8·16 비트(`code & 24`)만 직접 본다.
  - 레지스트리 오류도 종료 코드 1(info)로 보여 "통과"로 오해할 수 있다. 출력에 `Packages audited` 요약 줄이 없으면 검사가 안 돈 것으로 보고 실패시킨다.
  - 운영에 실리는 의존성(`--groups dependencies`)만 본다. 개발 도구까지 포함(`devDependencies`)하면 치명(16) 비트도 나온다(2026-12-06 종료 코드 28). 개발 도구는 서버 이미지에 들어가지 않아서 제외했다. 바꾸려면 `--groups dependencies`를 지운다.
  - **지금 상태로는 실패한다.** 2026-12-06 기준 운영 의존성에 높음 8건: `engine.io`(socket.io 경유, 2건 패치 >=6.6.12, >=6.6.13), `ws`(>=8.23.0, engine.io 경유), `effect`(>=3.22.1)와 `deepmerge-ts`(>=8.0.0)는 `prisma > @prisma/config` 경유. socket.io 쪽은 `yarn.lock`에서 `engine.io`·`ws`를 올리면 풀릴 가능성이 크고, prisma 쪽은 Prisma가 올려 줘야 할 수 있다. 의존성 업그레이드는 이 작업의 범위가 아니라서 하지 않았다.
- **gitleaks**: 액션은 push·PR에서는 그 변경분의 커밋 범위만 본다. 저장소 전체 기록은 Actions 탭에서 `CI`를 손으로 한 번 돌리면(`workflow_dispatch`) 훑는다. PR 댓글(`pull-requests: write` 필요)과 SARIF 산출물 업로드는 껐다: 권한을 읽기로 유지하고, 탐지된 값이 산출물에 남지 않게 하려는 것이다. 결과는 로그와 작업 요약에서 본다.
- **개발 service_role 키를 GitHub 비밀값에 두는 문제**: `storage.db-spec` 하나 때문에 모든 RLS를 우회하는 개발 프로젝트 키가 CI에 들어간다. 영향 범위는 개발 프로젝트뿐이고 포크 PR에는 주어지지 않는다. 그래도 싫다면 `api-db`의 `yarn test:db`를 `--testPathIgnorePatterns storage.db-spec`로 돌리고 두 비밀값(`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`)을 빼는 선택지가 있다(스토리지 어댑터 확인은 CI에서 빠진다). 소유자가 정한다.
- **개발 DB 디스크**: Step 0 참고. CI 부하까지 얹히므로 켜기 전에 용량을 확인한다.
- **`yarn test`가 끝난 뒤 Jest가 바로 끝나지 않는다**(`Jest did not exit one second after the test run has completed`). 로컬 확인에서 시험 자체는 13초인데 명령은 2분쯤 걸렸다. 열린 핸들이 남은 것으로 보이며 이 작업에서 고치지 않았다. 작업마다 `timeout-minutes`를 둬서 영원히 매달리지는 않는다.
- Flutter `3.44.5`는 로컬 버전과 같다. `api-contract`의 `dart format` 결과가 로컬과 달라지지 않게 같은 버전으로 고정했다.
