# 서버 이미지와 스테이징·운영 배포

- 상태: **파일은 만들었고, 켜는 일은 대기: 소유자 준비.** `api/Dockerfile`, `api/.dockerignore`, `.github/workflows/deploy.yml`, `api/scripts/smoke.ts`(`yarn smoke`), `scripts/check-image.sh`는 커밋됐고, CI에는 이미지 빌드·내용 확인 작업(`image`)이 들어갔다. 아래 9장의 Step 3~5(스테이징 배포, 종료 확인, 요청 IP 확인)는 소유자가 2장을 마치기 전에는 할 수 없다. 원격에 영향을 주는 일이라 소유자 확인이 필요하다.
- 호스팅 기준: **Google Cloud Run(서울, `asia-northeast3`), 최소 인스턴스 1, CPU 항상 할당, 관리형 Redis.** 계획 소유자 결정 7의 추천안이다. 소유자가 다른 곳을 고르면 `deploy.yml`의 `gcloud` 단계와 이 문서 2·4·8장이 바뀐다(이미지·smoke는 그대로다).
- 이 문서에는 비밀값을 적지 않는다. 이름만 적는다.
- 서비스 세부 사양은 공식 문서를 읽고 확인한 것만 적었고, 출처와 확인 날짜(2026-12-06)를 붙였다. 확인하지 못한 것은 **[확인 필요]**로 남겼다(10장에 모았다).

## 1. 한눈에 보는 흐름

| | 스테이징 | 운영 |
|---|---|---|
| 시작 | `main`의 CI가 성공하면 자동(`workflow_run`, 성공·`main`·push만) | `v1.2.3` 모양의 태그 push |
| GitHub 환경 | `staging` | `production`(소유자 승인이 있어야 작업이 시작) |
| 추가 확인 | 서비스의 `DEPLOY_ENV`가 `staging`인지 | 태그의 커밋이 `main`에 있고 그 커밋의 CI가 성공했는지, 서비스의 `DEPLOY_ENV`가 `production`인지, **스테이징 smoke 두 번을 통과해 `staged-<커밋 SHA>` 표시가 붙은 이미지인지** |
| 서버 주소 | `staging-api.<도메인>` | `api.<도메인>` |

순서(스테이징·운영 같다. 단 운영은 이미지를 만들지 않고 `staged-` 표시가 붙은 이미지를 받는다): 서비스 확인 → 이미지 빌드·확인·push → 같은 이미지로 마이그레이션 일회성 작업 → 새 판을 트래픽 0으로 올림 → 새 판 smoke → 트래픽 100% 이동 → 공개 주소 smoke → (스테이징만) 이미지에 `staged-<SHA>` 표시 → 어느 단계든 실패하면 이전 판으로 되돌리고 `cand` 이름표를 지우고 멈춤.

## 2. 소유자가 준비할 것 (Step 0)

아직 아무것도 만들어지지 않았다. 아래를 만들고 "준비됐다"고 알리면 실행자가 3장 이후를 이어간다.

### 2.1 Google Cloud

1. 프로젝트: 스테이징용과 운영용을 따로 둔다(권장). Cloud Run, Secret Manager, 데이터베이스, Redis는 프로젝트(환경)별로 나뉜다. **이미지 저장소(Artifact Registry)만 둘이 하나를 같이 쓴다**(3번). 한 프로젝트에 둘을 두어도 `deploy.yml`은 환경별 변수만 다르면 같이 돈다.
2. 켜 둘 API: Cloud Run Admin, Artifact Registry, Secret Manager, IAM Credentials, Security Token Service, (Redis를 Memorystore로 쓰면) Memorystore. **[확인 필요]** 정확한 API 이름은 프로젝트 만들 때 콘솔의 안내를 따른다.
3. Artifact Registry 저장소: **스테이징·운영이 하나를 같이 쓴다.** 형식 Docker, 지역 `asia-northeast3`. 어느 프로젝트에 두어도 되고(권장: 스테이징 프로젝트 또는 별도 공용 프로젝트), 저장소 위치는 **저장소 수준 GitHub 변수** `AR_PROJECT_ID`, `AR_LOCATION`, `AR_REPOSITORY`로 두 환경이 같은 값을 읽는다. 이미지 이름은 워크플로가 `cora-api`로 붙이고 태그는 커밋 SHA다.
   - 왜 하나인가: "운영에는 스테이징에서 확인한 바로 그 이미지가 간다"는 약속을 지키려는 것이다. 환경마다 저장소를 두면 그 이미지를 운영 저장소로 복사하는 단계가 필요한데, 복사도 다른 프로젝트의 저장소를 읽을 권한이 있어야 하고 복사본의 digest를 다시 확인해야 한다. 하나를 같이 쓰면 운영은 만들지도 복사하지도 않고 같은 digest를 읽기만 한다.
   - 권한(이 저장소 기준, 자리 표시만): ① 스테이징 배포용 서비스 계정 → 이 저장소의 `Artifact Registry Writer`(`roles/artifactregistry.writer`). 이 계정이 smoke 통과 뒤 `staged-<SHA>` 태그도 붙인다. **[확인 필요]** Writer 역할에 태그 추가 권한이 들어 있는지는 문서로 확인하지 못했다. 첫 스테이징 배포의 "표시 붙이기" 단계가 권한 오류로 실패하면 태그 권한이 있는 역할을 더한다. ② 운영 배포용 서비스 계정 → 이 저장소의 `Artifact Registry Reader`(`roles/artifactregistry.reader`)**만**(운영은 이미지를 올리지도, `staged-` 표시를 붙이지도 못한다). ③ 운영 프로젝트의 Cloud Run 서비스 에이전트(`service-<운영 프로젝트 번호>@serverless-robot-prod.iam.gserviceaccount.com`) → 같은 저장소의 `Artifact Registry Reader`: 다른 프로젝트의 이미지를 Cloud Run이 받아 오려면 필요하다. 마이그레이션 일회성 작업도 같은 서비스 에이전트로 받는다. ④ 스테이징 프로젝트의 Cloud Run 서비스 에이전트 → 저장소가 스테이징 프로젝트 밖에 있다면 같은 `Reader`. **[확인 필요]** 서비스 에이전트의 정확한 주소와 필요한 역할은 Cloud Run 공식 문서의 "다른 프로젝트의 Artifact Registry 이미지 배포" 항목으로 처음 배포 전에 확인한다.
4. Cloud Run 서비스(스테이징·운영 각각): **소유자가 `gcloud`로 한 번 만든다. 워크플로는 서비스를 만들지 않고, 서비스가 없으면 이미지를 올리기 전에 오류로 멈춘다.** 이유: 이 서버는 필수 환경변수와 비밀값이 없으면 시작을 거부하고, 서비스는 외부 접속을 허용해야 smoke가 받을 수 있다. 워크플로가 이것 없이 만든 서비스는 뜨지 못하고 되돌릴 판도 없다. 5번의 서비스 계정, 2.3의 Secret Manager 비밀값, 환경변수 파일을 먼저 준비한 뒤 아래를 한 번 실행한다(값은 적지 않았다. `<>`는 소유자가 채운다).
   ```bash
   # env.<환경>.yaml: 일반 환경변수 파일(소유자의 로컬에만 둔다, 커밋하지 않는다).
   # 키 이름은 api/.env.example와 2.3의 표를 따른다(NODE_ENV, DEPLOY_ENV, ALLOW_FAKE_ADAPTERS(스테이징만), TRUST_PROXY_HOPS, *_ADAPTER, SUPABASE_URL, ...). 쉼표가 든 값(예: ADMIN_WEB_ALLOWED_IPS)이 있어 파일로 준다.
   gcloud run deploy <서비스> \
     --project <프로젝트> --region asia-northeast3 \
     --image us-docker.pkg.dev/cloudrun/container/hello \
     --service-account <실행용 서비스 계정 이메일> \
     --env-vars-file env.<환경>.yaml \
     --set-secrets DATABASE_URL=<비밀 이름>:latest,DIRECT_URL=<비밀 이름>:latest,SUPABASE_SERVICE_ROLE_KEY=<비밀 이름>:latest,REDIS_URL=<비밀 이름>:latest,<2.3 표의 나머지 비밀: 환경변수 이름>=<비밀 이름>:latest \
     --min-instances 1 --no-cpu-throttling --timeout 3600 --session-affinity \
     --allow-unauthenticated
   ```
   - `--image`의 `hello`는 Cloud Run의 공개 견본 이미지(자리 표시용)다. 서비스가 일단 존재하고 환경변수·비밀값·접속 허용이 붙게 하려는 것이다. **첫 워크플로가 진짜 이미지를 트래픽 0으로 올려 확인한 뒤 옮긴다.** 그 첫 배포가 실패하면 이 견본 판으로 되돌아간다(견본 판은 서버가 아니라서 앱은 못 쓰지만 서비스는 그대로 있다). 견본 이미지 주소는 Cloud Run 공식 문서의 예시(요청 시간 제한 문서의 Terraform 예)에서 가져왔고, 이 서비스 생성 명령 자체는 아직 한 번도 실행해 보지 않았다. **[확인 필요]**
   - Redis가 사설 주소면 Cloud Run의 VPC 연결 옵션을 이 명령에 더한다(2.2 [확인 필요]).
   - 외부 접속 허용(`--allow-unauthenticated`): 앱이 로그인 전에 `/config`를 읽는다. 워크플로는 IAM 정책을 건드리지 않는다.
   - 이후 배포(워크플로)는 이미지·최소 인스턴스·CPU·요청 시간 제한·서비스 계정, 그리고 **`NODE_ENV`**를 바꾸고 나머지 설정(환경변수·비밀값)은 이전 판에서 이어진다(`gcloud run deploy`의 기본 동작). **워크플로가 `NODE_ENV`를 덮어쓴다:** `production`으로 고정한다(스테이징·운영 둘 다. 이미지의 `ENV`는 서비스 환경변수가 덮으므로, env 파일에 `NODE_ENV=development`가 남아도 안전장치가 꺼진 채 뜨지 않게).
   - **워크플로는 `DEPLOY_ENV`를 덮어쓰지 않는다. 같아야 통과한다.** 서비스 확인 단계가 서비스에 적힌 `DEPLOY_ENV`를 읽어, 이 배포의 기대값(`github.event_name`에서 나온 값: 태그 push면 `production`, 아니면 `staging`. `vars.*`처럼 바꿀 수 있는 변수에서 읽지 않는다)과 다르면 **이미지를 올리거나 마이그레이션을 하기 전에, 서비스에는 아무 명령도 보내지 않고 멈춘다.** 이유: `GCP_PROJECT_ID`·`CLOUD_RUN_SERVICE`를 환경이 아니라 저장소 수준 변수로 잘못 두면 승인 없는 `main` push가 운영 서비스를 가리킬 수 있는데, 예전처럼 덮어쓰면 그 운영 서비스가 `staging`으로 바뀌어 Sentry 필수와 가짜 금지가 풀린다. 그래서 **첫 생성 때 env 파일에 `DEPLOY_ENV`를 환경에 맞게 반드시 적는다**(스테이징 `staging`, 운영 `production`). 틀린 값이 들어갔으면 워크플로가 고치지 않으니 소유자가 `gcloud run services update <서비스> --update-env-vars DEPLOY_ENV=<값>`로 손으로 고친다.
   - 운영 배포는 `--remove-env-vars ALLOW_FAKE_ADAPTERS`를 함께 넣어(gcloud 문서: `--update-env-vars`와 같이 쓸 수 있고 지우기가 먼저 적용된다) 서비스에 남아 있던 가짜 허용을 지운다(`DEPLOY_ENV=production`이면 이 변수는 있기만 해도 서버가 시작을 거부한다). 스테이징은 `--update-env-vars NODE_ENV=production`만 넣는다. **[확인 필요]** 지울 변수가 서비스에 없을 때 `--remove-env-vars`가 오류 없이 지나가는지는 첫 운영 배포에서 확인한다.
   - 마이그레이션 일회성 작업은 워크플로가 만든다(없으면 생성, 있으면 갱신). 서비스는 그렇지 않다.
5. 서비스 계정 둘:
   - 실행용(`CLOUD_RUN_RUNTIME_SERVICE_ACCOUNT`): 서비스와 마이그레이션 작업이 쓰는 계정. Secret Manager의 해당 비밀값에 대한 `Secret Manager Secret Accessor`만 준다.
   - 배포용(`GCP_DEPLOY_SERVICE_ACCOUNT`): GitHub Actions가 빌려 쓰는 계정(환경마다 하나씩). 필요한 권한: 공용 이미지 저장소에 대해 스테이징은 쓰기, **운영은 읽기만**(3번), Cloud Run 서비스·작업 배포·실행·트래픽 변경, 실행용 계정에 대한 `Service Account User`(서비스에 계정을 붙이려면 필요). 키 파일은 만들지 않는다.
6. Workload Identity Federation(키 파일 없는 인증): 풀과 GitHub 제공자를 만든다. **저장소만 보면 부족하다. 계정을 환경별로 나눠 빌려 준다.** 이유: 저장소 조건만 걸면 이 저장소의 아무 브랜치·아무 워크플로(`id-token: write`가 있는 것)가 스테이징 배포 계정을 빌릴 수 있고, 그 계정은 이미지 저장소 Writer라서 smoke를 거치지 않은 이미지에 `staged-<SHA>` 표시를 붙일 수 있다. 그러면 운영의 "스테이징을 통과한 커밋만" 관문이 뚫린다(운영 배포 계정도 승인 없이 빌릴 수 있게 된다). `deploy.yml`의 "관문을 우회하지 못한다"는 이 설정이 전제다.
   1. 제공자(`https://token.actions.githubusercontent.com`): 속성 조건은 저장소만 거른다(`assertion.repository == '<소유자>/<저장소>'`). 속성 매핑에 **`attribute.environment=assertion.environment`**를 더한다(기본 `google.subject=assertion.sub`, `attribute.repository=assertion.repository`는 유지). 필요하면 `attribute.ref=assertion.ref`도 더한다. GitHub의 OIDC 토큰에는 잡이 환경을 쓰면 `environment` 클레임이 실리고, 이 워크플로의 잡은 항상 환경(`staging` 또는 `production`)을 쓴다. 매핑은 `--attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.environment=assertion.environment"` 꼴이다. 이미 만든 제공자는 `gcloud iam workload-identity-pools providers update-oidc`의 같은 플래그로 고친다. **[확인 필요]** `update-oidc`의 `--attribute-mapping`이 기존 매핑을 통째로 바꾸는지 더하는지는 문서에 없다. 통째로 바꾼다고 보고, 기존 매핑 전부와 새 것을 함께 적는다(`describe`로 먼저 본다).
   2. 배포용 서비스 계정에 `Workload Identity User`(`roles/iam.workloadIdentityUser`)를 **환경별 `principalSet`으로만** 준다: 스테이징 계정에는 `principalSet://iam.googleapis.com/<풀 전체 이름>/attribute.environment/staging`, 운영 계정에는 `.../attribute.environment/production`. 저장소 전체(`attribute.repository/...`)나 `principal://...subject/...` 하나로 주지 않는다. 명령은 `gcloud iam service-accounts add-iam-policy-binding <배포용 계정> --role roles/iam.workloadIdentityUser --member "principalSet://..."`이다.
   3. 이렇게 하면 스테이징 계정은 `environment: staging`을 쓰는 실행만, 운영 계정은 `environment: production`을 쓰는 실행만 빌린다. 환경은 2.5의 배포 브랜치 제한(스테이징은 `main`, 운영은 태그 `v*`)으로 해당 ref에서만 쓸 수 있다. 다른 브랜치에서 돌린 실험 워크플로는 환경을 쓸 수 없어(쓰려 해도 제한에 걸린다) 두 계정 어느 쪽도 못 빌린다.
   4. `ref` 매핑을 더하는 선택: `workflow_run`으로 시작한 스테이징 실행의 `ref`가 기본 브랜치(`refs/heads/main`)라는 것은 GitHub 문서에서 읽지 못했다. **[확인 필요]** 확인되기 전에는 `attribute.ref`를 조건으로 쓰지 않고, 환경 + 2.5의 배포 브랜치 제한을 방어선으로 한다.
   5. 제공자 전체 이름(`projects/<번호>/locations/global/workloadIdentityPools/<풀>/providers/<제공자>`)이 비밀값 `GCP_WORKLOAD_IDENTITY_PROVIDER`다. 풀·제공자 만들기와 `principalSet` 명령의 기본형은 `google-github-actions/auth`의 README(Workload Identity Federation 항목, https://github.com/google-github-actions/auth)가 `attribute.repository` 기준으로 보여 준다. 환경 기준으로 바꾸는 것은 위 매핑 한 줄과 `attribute.repository` → `attribute.environment` 한 단어다. 플래그 출처: https://docs.cloud.google.com/sdk/gcloud/reference/iam/workload-identity-pools/providers/create-oidc (`--attribute-mapping=[KEY=VALUE,…]`, `--attribute-condition`), `.../providers/update-oidc`(같은 플래그), 환경 클레임: https://docs.github.com/en/actions/reference/security/oidc (`environment` 클레임, 2026-12-12 확인). **[확인 필요]** 풀을 프로젝트마다 둘지 하나만 둘지는 소유자 결정. 매핑·바인딩은 원격 설정이라 실행자가 하지 않고 소유자가 한다(`launch-checklist.md`의 배포 환경 줄).

### 2.2 Redis

작업 큐(BullMQ)와 실시간(Socket.IO Redis 어댑터)이 쓴다. `REDIS_URL` 하나다.

- 지속성 켬(BullMQ 문서: AOF 권장). 메모리 정책 `noeviction`(BullMQ 문서: 이 값이어야 큐 데이터가 밀려나지 않는다). 출처: https://docs.bullmq.io/guide/going-to-production, 2026-12-06 확인.
- TLS: 켠다(`REDIS_URL`이 `rediss://`로 시작). 서버는 ioredis로 `REDIS_URL`을 그대로 쓴다. **[확인 필요]** 선택한 관리형 Redis의 TLS가 서버 인증서를 공용 CA가 아니라 자체 CA로 내주면(Memorystore는 TLS 사용 시 CA 인증서를 클라이언트에 설치해야 한다고 한다, https://cloud.google.com/memorystore/docs/redis/about-in-transit-encryption, 2026-12-06) 서버 코드나 이미지에 CA를 넣는 변경이 필요하다. 어느 상품을 쓸지 정해지면 실행자가 확인한다.
- **[확인 필요]** Memorystore가 지속성(AOF 또는 RDB)과 `noeviction` 설정을 어떤 등급·상품에서 지원하는지는 확인하지 못했다(공식 지속성 문서가 이 확인 때 읽히지 않았다). 상품을 고를 때 소유자와 실행자가 함께 확인한다.
- **[확인 필요]** Cloud Run에서 사설 주소의 Redis로 가는 연결(Direct VPC egress 또는 서버리스 VPC 커넥터) 설정.
- 스테이징과 운영은 인스턴스를 나눈다(큐 데이터가 섞이지 않게).

### 2.3 Secret Manager와 환경변수

값은 소유자가 넣고 나는 이름만 안다. 이름은 `cora-<환경>-<키를 소문자·하이픈으로>` 모양을 제안한다(예: `cora-staging-database-url`). 서비스에는 `--set-secrets KEY=이름:latest`로 붙인다. 정확한 필수 여부는 `api/.env.example`와 `api/src/core/config/env.ts`가 정한다.

| 환경변수 | 종류 | 비고 |
|---|---|---|
| `DATABASE_URL` | 비밀 | 트랜잭션 풀러(6543), `?pgbouncer=true`. 서비스·마이그레이션 작업 |
| `DIRECT_URL` | 비밀 | **세션 풀러(5432)**. 서버는 시작할 때 비어 있으면 거부한다. 마이그레이션 작업이 이것으로 `prisma migrate deploy`를 돈다 |
| `SUPABASE_URL` | 일반 | 그 환경의 Supabase 프로젝트 주소 |
| `SUPABASE_SERVICE_ROLE_KEY` | 비밀 | 운영에서 비면 시작을 거부한다 |
| `REDIS_URL` | 비밀 | 2.2 |
| `PAYOUT_ACCOUNT_KEY`, `PAYMENT_WEBHOOK_SECRET`, `SEND_SMS_HOOK_SECRET`, `ADMIN_TOTP_KEY`, `SNS_TOKEN_KEY` | 비밀 | 운영 필수 여부는 `env.ts`. 키 하나를 환경 둘이 나눠 쓰지 않는다 |
| `FCM_SERVICE_ACCOUNT_JSON` | 비밀 | `PUSH_ADAPTER=real`일 때 |
| `NAVER_SEARCH_CLIENT_ID`, `NAVER_SEARCH_CLIENT_SECRET` | 비밀 | 장소 검색이 real일 때 |
| `RESEND_API_KEY` | 비밀 | `OPERATOR_ALERT_ADAPTER=real`일 때(운영자 알림 메일, `docs/integrations/resend.md`) |
| `OPERATOR_ALERT_FROM` | 일반 | 같음. 인증된 도메인의 보내는 주소 |
| `DEPLOY_ENV` | 일반 | **스테이징이면 `staging`, 운영이면 `production`(둘 중 하나, 필수). 서비스를 처음 만들 때 소유자가 적는다. 배포 워크플로는 덮어쓰지 않고, 기대값과 다르면 멈춘다(2.1 4번).** 둘 다 `NODE_ENV=production`이라서 이 값으로 가른다. `NODE_ENV=production`인데 비었거나 다른 값이면 서버가 시작을 거부한다(어느 환경인지 모르는 채 뜨지 않게). 개발·시험은 필요 없다. 가짜 연동 허용·`SENTRY_DSN` 필수 여부·Sentry의 `environment` 태그가 모두 이 값 하나로 정해진다 |
| `ALLOW_FAKE_ADAPTERS` | 일반 | **스테이징 전용.** 가짜(`fake`)로 뜨게 허용할 어댑터 키 이름을 쉼표로 적는다(예: `PAYMENT_ADAPTER,PAYOUT_ADAPTER`). 목록에 있는 키만 `fake`가 허용되고, 목록 밖의 `fake`는 그대로 시작을 거부한다. 어댑터 키가 아닌 이름(오타 포함)이면 시작을 거부한다. **`DEPLOY_ENV=production`이면 값이 있기만 해도 시작을 거부한다**(쉼표·공백뿐인 값도 거부. 운영 설정에는 이 변수를 아예 만들지 않고, 운영 배포는 워크플로가 이 변수를 지운다). 스테이징은 시작 때 허용된 키 이름을 한 줄 경고로 남긴다 |
| `SENTRY_DSN` | 비밀 | 오류 추적(Sentry) 서버용 DSN. **`DEPLOY_ENV=production`이면 필수:** 비었거나 모양이 틀리면 시작을 거부하고, 모양은 맞는데 Sentry를 시작하지 못해도(SDK 오류) 거부한다. **`DEPLOY_ENV=staging`이면 비어도 시작하고 시작 때 경고만 남긴다.** 값을 적었는데 모양이 틀리면 스테이징도 거부한다. 앱은 별도 DSN을 릴리스 빌드의 `--dart-define=SENTRY_DSN`으로 준다. 데이터 지역은 `docs/launch/backup-restore.md` 3.2 |
| `NODE_ENV` | 일반 | **스테이징도 `production`. 배포 워크플로가 매 배포마다 `production`으로 덮어쓴다(2.1 4번).** 서버도 `DEPLOY_ENV`가 있는데 `NODE_ENV`가 `production`이 아니면 시작을 거부한다. `/docs`가 없어야 smoke가 통과하고, 가짜 연동을 거부하는 검사(`assertNoFakesInProduction`)도 같은 값에 달려 있다. 스테이징과 운영의 차이는 `DEPLOY_ENV`다. 스테이징은 연동 업체의 테스트 환경에 붙는다 |
| `*_ADAPTER` | 일반 | 운영은 모두 `real`(fake면 시작 거부). 스테이징도 `real`이 기본이지만 `real` 구현이 아직 없는 키(아래)는 `fake`로 두고 `ALLOW_FAKE_ADAPTERS`에 적는다. `CONTENT_DRAFT_ADAPTER`는 없어졌다(아래) |
| `TRUST_PROXY_HOPS` | 일반 | 8장 |
| `TERMS_VERSION`, `PRIVACY_VERSION`, `OPERATOR_EMAIL`, `API_PUBLIC_BASE_URL`, `ADMIN_WEB_ENABLED`, `ADMIN_WEB_ALLOWED_IPS` 등 | 일반 | `.env.example` 참고 |

> **결정됨(소유자 12/6, R26): 스테이징은 `DEPLOY_ENV=staging`과 `ALLOW_FAKE_ADAPTERS`로 뜬다. 운영은 그대로 막혀 있다.**
> - 스테이징도 `NODE_ENV=production`이라 예전에는 `fake`면 `assertNoFakesInProduction`이, `real`이면 모듈의 "아직 구현되지 않았어요"가 막았다. 이제 스테이징(`DEPLOY_ENV=staging`)은 `ALLOW_FAKE_ADAPTERS`에 적은 키만 `fake`로 뜰 수 있다. `real` 구현이 아직 없는 키: `PAYMENT_ADAPTER`, `PAYOUT_ADAPTER`, `VIEW_COUNT_ADAPTER`, `INSTAGRAM_ADAPTER`, `PLATFORM_METRICS_ADAPTER`, `SNS_CONNECT_ADAPTER`(연결·콜백), `POST_PLACE_REF_ADAPTER`, `SMS_ADAPTER`. 이 키들을 `fake`로 두고 `ALLOW_FAKE_ADAPTERS=PAYMENT_ADAPTER,PAYOUT_ADAPTER,VIEW_COUNT_ADAPTER,INSTAGRAM_ADAPTER,PLATFORM_METRICS_ADAPTER,SNS_CONNECT_ADAPTER,POST_PLACE_REF_ADAPTER,SMS_ADAPTER`처럼 적으면 스테이징이 뜬다(필요한 키만 적는다). `real`이 있는 키는 `PUSH`(FCM), `STORE_LINK`, `OPERATOR_ALERT`(Resend), `PLACE_SEARCH`, `BLOG_FEED`, `AUTH_ADMIN`뿐이라 `real`로 둔다.
> - **운영(`DEPLOY_ENV=production`)은 아직 뜰 수 없다.** 위 8개 키의 `real` 구현이 없어서, `fake`면 시작 거부이고 `real`이면 "아직 구현되지 않았어요"로 거부된다. 운영 설정에 `ALLOW_FAKE_ADAPTERS`를 적으면 값이 있기만 해도 시작을 거부한다. 운영 출시 조건은 결제·지급(19·20), 조회수·인스타그램(21·22), SMS 업체(11) 등의 `real` 구현이다.
> - `CONTENT_DRAFT_ADAPTER`는 없어졌다. AI 제작을 하지 않기로 해서(2026-12-03) `real`이 영영 없으므로 가짜/진짜 스위치를 지우고, AI 초안 기능은 2026-12-06에 서버(`ContentDraftPort`, `/stores/me/content-drafts`)와 앱(온보딩 초안 단계, `/store/drafts`, 하단 메뉴 `AI 글`)에서 지웠다. 보관함의 재협업 인사 글은 포트 없이 서버의 고정 문안으로 만든다. 배포 설정에 `CONTENT_DRAFT_ADAPTER`가 남아 있어도 읽지 않고 무시한다.
> - 스테이징에서 `fake`로 두는 키 때문에 막히는 확인: `SMS_ADAPTER=fake`면 인증번호 문자가 나가지 않아 전화번호 로그인을 시험할 수 없다(`SEND_SMS_HOOK_SECRET`도 비면 훅이 모든 요청을 거절한다). 운영 모드(`NODE_ENV=production`)에서는 `/dev/fake-payments/*` 경로가 없어 가짜 결제를 승인할 길이 없다. 이 둘이 필요한 스테이징 확인은 각 어댑터의 `real`이 생길 때까지 할 수 없다.
- 마이그레이션 작업은 `DATABASE_URL`과 `DIRECT_URL`만 쓴다. 변수 `MIGRATE_JOB_SECRETS`에 `DATABASE_URL=cora-staging-database-url:latest,DIRECT_URL=cora-staging-direct-url:latest`처럼 적는다(비밀 이름이지 값이 아니라 일반 변수다).
- 이 이미지에는 `.env`가 없다. 서버는 `.env`가 없어도 셸·호스팅의 환경변수를 그대로 읽는다(`main.ts`의 dotenv는 있으면 읽고 셸 값을 덮어쓰지 않는다).

### 2.4 도메인

- `api.<도메인>`(운영), `staging-api.<도메인>`(스테이징). 소유자가 도메인을 정한다.
- **[확인 필요]** Cloud Run에 직접 도메인을 연결할지(도메인 매핑), 로드밸런서를 앞에 둘지. 이 선택이 `TRUST_PROXY_HOPS`를 바꾼다(8장). 연결 전에는 서비스 기본 주소(`*.run.app`)로 배포·smoke가 돈다.
- 앱의 서버 주소(`app/config/*.example.json`의 API 주소)는 도메인이 정해지면 소유자가 환경별 설정 파일에 넣는다.

### 2.5 GitHub 환경 `staging`, `production`

(이미지 저장소 위치 `AR_*` 세 변수만 환경이 아니라 저장소 수준으로 둔다. 나머지는 아래 표대로 환경마다 따로.)

Settings → Environments에서 둘을 만든다. **`production`에는 Required reviewers(소유자)를 켠다.** 그리고 **배포 브랜치·태그 제한(Deployment branches and tags → Selected branches and tags → Add deployment branch or tag rule)을 건다: `staging`은 브랜치 `main`만, `production`은 태그(Ref type: Tag) `v*`만.** 이유: 2.1 6번의 환경별 WIF 바인딩이 "환경을 쓰는 실행만 계정을 빌린다"인데, 환경을 아무 ref에서나 쓸 수 있으면 다른 브랜치의 워크플로가 `environment: staging`을 적어 스테이징 계정을 빌릴 수 있다. 브랜치 규칙과 태그 규칙은 따로 더한다(브랜치 규칙이 태그를 덮지 않는다). 출처: https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments (2026-12-12 확인). **[확인 필요]** 태그 규칙 `v*`가 와일드카드로 맞는지는 그 문서에 없다. 규칙 입력 화면의 설명이나 첫 운영 태그 배포가 환경 제한에 걸리지 않는지로 확인하고, 안 맞으면 패턴을 고친다. 이 제한은 `deploy.yml`이 이미 확인하는 "태그가 `vX.Y.Z`·main에 있음·CI 성공"을 대신하지 않고 겹쳐 막는 것이다. 같은 이름의 변수·비밀값을 환경마다 따로 넣는다(`deploy.yml`이 이 이름으로 읽는다).

| 이름 | 종류 | 값 |
|---|---|---|
| `GCP_PROJECT_ID` | 변수 | 프로젝트 ID |
| `GCP_REGION` | 변수 | `asia-northeast3` |
| `AR_PROJECT_ID`, `AR_LOCATION`, `AR_REPOSITORY` | **저장소 수준 변수**(환경이 아니라 Settings → Secrets and variables → Actions → Variables) | 공용 Artifact Registry의 프로젝트 ID, 지역, 저장소 이름. 스테이징·운영이 같은 값을 읽는다(2.1 3번) |
| `CLOUD_RUN_SERVICE` | 변수 | 서비스 이름(예: `cora-api-staging`, `cora-api`) |
| `CLOUD_RUN_MIGRATE_JOB` | 변수 | 마이그레이션 작업 이름(예: `cora-api-migrate-staging`). 없으면 워크플로가 만든다 |
| `CLOUD_RUN_RUNTIME_SERVICE_ACCOUNT` | 변수 | 실행용 서비스 계정 이메일 |
| `MIGRATE_JOB_SECRETS` | 변수 | 2.3 |
| `PUBLIC_BASE_URL` | 변수(선택) | `https://staging-api.<도메인>` 같은 공개 주소. 비우면 서비스 기본 주소로 smoke |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | 비밀 | 2.1 6번 |
| `GCP_DEPLOY_SERVICE_ACCOUNT` | 비밀 | 배포용 서비스 계정 이메일 |
| `SMOKE_SUPABASE_URL` | 변수(선택) | 그 환경의 Supabase 주소. `GET /me` 확인용 |
| `SMOKE_SUPABASE_PUBLISHABLE_KEY` | 비밀(선택) | 그 환경의 공개 키(publishable key). 서비스 역할 키가 아니다 |
| `SMOKE_TEST_PHONE`, `SMOKE_TEST_OTP` | 비밀(선택) | Supabase 테스트 번호(`+82100000XXXX`)와 고정 인증번호 |

- `SMOKE_*` 넷은 **모두 있거나 모두 없어야** 한다. 모두 없으면 `GET /me` 확인은 "건너뜀"으로 남고, 일부만 있으면 smoke가 실패한다(오타로 조용히 빠지는 것을 막으려는 것이다). Supabase 휴대폰 로그인과 테스트 번호 설정(Task 11)이 끝난 뒤 채운다.
- 운영 Supabase의 테스트 번호는 런칭 전에 제거하거나 만료일을 앞당기라고 Supabase 문서가 경고한다(`docs/integrations/supabase-auth.md` 3·11장). 운영 환경에는 `SMOKE_TEST_*`를 넣지 않는 것을 기본으로 하고, 넣을지는 소유자가 정한다.

## 3. 이미지

- 파일: `api/Dockerfile`, `api/.dockerignore`. **이미지는 CI에서만 만든다**(로컬에서 만들지 않는다 — 소유자 결정, 디스크 절약). 그래서 이 작업을 하는 동안에도 이미지를 한 번도 로컬에서 빌드하지 않았고, 첫 확인은 CI의 `image` 작업이다. 첫 CI에서 실패하면 그 로그를 보고 고친다(미확인 가정은 7·10장).
- 두 단계: 빌드 단계(`node:26-slim`, `yarn install --frozen-lockfile`, `yarn build`, 개발 의존성을 지우고 `prisma generate`)와 실행 단계(운영 의존성 + `dist` + `prisma/` + `admin-web/` + `package.json`). 기준 이미지는 digest로 고정했다(7장).
- 비루트: 기준 이미지의 `node` 사용자(uid 1000)로 뜬다. `CMD ["node", "dist/main.js"]`는 셸을 거치지 않아 `SIGTERM`을 node가 직접 받는다.
- 이미지에 없는 것: `.env*`(`.dockerignore`), `seed/`, `test/`, `scripts/`, `src/`, 개발 의존성, 관리자 웹의 `*.test.mjs`. `.env.example`도 넣지 않는다(이미지에서 키 이름을 볼 일이 없다).
- 내용 확인: `scripts/check-image.sh <이미지>`가 컨테이너를 **네트워크 없이** 띄워 검사한다: 비루트, 위 항목 없음, 필수 파일(`dist/main.js`, `dist/ops-main.js`, `prisma/migrations`, `admin-web/index.html`) 있음, Prisma 클라이언트가 만들어져 있음, `prisma --version`이 네트워크 없이 동작(엔진이 이미지 안에 있음). 앱은 시작하지 않으므로 환경변수·DB가 필요 없다.
- 실행 위치 두 곳: CI의 `image` 작업(PR·`main` push마다, 밀지 않음)과 배포 워크플로(밀기 직전). CI에 둔 이유는 깨진 Dockerfile을 배포 날이 아니라 PR에서 알기 위해서다. 배포 워크플로에서도 다시 하는 이유는 레지스트리에 올리는 마지막 관문이기 때문이다.
- Prisma가 쓰는 시스템 OpenSSL은 `apt-get install openssl ca-certificates`로 넣었다(slim 이미지에는 없다).
- Node 26 기준 이미지에는 yarn이 없어(`nodejs/docker-node`의 26 Dockerfile에 설치가 없다, 2026-12-06 확인) 빌드 단계에서 `npm install --global yarn@1.22.22`로 설치한다(`yarn.lock` v1과 같은 버전).

## 4. 배포 순서 (`deploy.yml`이 하는 일)

1. (운영만) 태그가 `vX.Y.Z` 모양이고, 그 커밋이 `main`에 있고(`compare` API), 그 커밋의 CI(`ci.yml`, push)가 성공했는지 확인. 아니면 멈춘다.
2. 필수 환경 값이 모두 있는지 확인(이름만 출력).
3. `yarn install`(smoke용). GCP 인증보다 먼저 한다: 서드파티 `postinstall`이 인증 정보를 볼 수 없게.
4. Workload Identity Federation으로 GCP 인증(키 파일 없음), `gcloud` 설정, `docker`가 Artifact Registry에 push하도록 설정.
5. 서비스 확인: Cloud Run 서비스가 있는지 본다. **없으면 여기서 멈춘다**(2.1 4번). 있으면 서비스에 적힌 `DEPLOY_ENV`가 이 배포의 기대값(스테이징 `staging`, 운영 `production`)과 같은지 본다. **다르면 서비스에는 아무 명령도 보내지 않고 멈춘다**(덮어쓰지 않는다. 배포 대상이 잘못 가리킨 것일 수 있다). 같으면 지금 트래픽을 받는 판의 이름을 기억한다(되돌릴 곳). 이미지를 올리거나 마이그레이션을 하기 전에 하는 이유는 서비스가 없어 멈출 일을 앞에서 알리려는 것이다.
6. 이미지: 공용 저장소(`AR_PROJECT_ID`/`AR_LOCATION`/`AR_REPOSITORY`, 2.1 3번)에서 `gcloud artifacts docker images describe`로 찾는다. "없음"과 그 밖의 오류(권한·네트워크)를 구별한다.
   - **스테이징**: `cora-api:<커밋 SHA>`가 있으면 받아서 그대로 쓰고(다시 만들지 않는다), 없으면 `api/`에서 빌드해 push한다. 이 이미지는 마이그레이션·smoke보다 **먼저** push되므로 스테이징에서 실패하고 되돌린 커밋의 이미지도 레지스트리에 남는다.
   - **운영(태그 push)**: `cora-api:staged-<커밋 SHA>`만 찾는다. 이 표시는 12번(스테이징 smoke 두 번 통과 뒤)에서만 붙는다. 있으면 받아서 그대로 쓰고, **없으면 이미지를 만들지도 push하지도 않고 멈춘다**(스테이징을 끝까지 통과한 커밋만 운영으로 간다. 레지스트리에 이미지가 있다는 것만으로는 부족하다. 운영 배포용 계정은 이 저장소를 읽기만 한다).
   - 그 밖의 오류(권한·네트워크): 멈춘다. 같은 태그를 다른 이미지로 덮어쓰지 않기 위해서다.
   - 어느 쪽이든 `check-image.sh`로 확인하고, 새로 만든 경우에만 push한다. 이후 단계에는 태그가 아니라 **digest**를 쓴다.
7. 마이그레이션: `gcloud run jobs deploy`로 일회성 작업을 같은 이미지(digest)로 갱신(`/app/node_modules/.bin/prisma migrate deploy`, 재시도 0, 제한 10분)하고 `execute --wait`. 실패하면 여기서 멈추고 서비스는 그대로다.
8. 새 판을 **트래픽 0**으로 올리고 이름표 `cand`를 붙인다: `--min-instances 1 --no-cpu-throttling --timeout 3600 --session-affinity`. 판 이름은 `<서비스>-<커밋7자>-r<실행번호>-<시도>`.
9. 1차 smoke: `cand` 주소에 `yarn smoke --base <주소>`. 사용자는 아직 옛 판을 쓴다.
10. 트래픽 100%를 새 판으로 이동(`update-traffic --to-revisions <새 판>=100`).
11. 2차 smoke: 공개 주소(`PUBLIC_BASE_URL`, 없으면 서비스 기본 주소).
12. (스테이징만) 이 이미지(digest)에 `gcloud artifacts docker tags add`로 `cora-api:staged-<커밋 SHA>`를 붙인다. 10·11번의 smoke가 모두 통과한 뒤에만 도달한다. 같은 커밋의 스테이징을 다시 돌릴 때 이 태그가 이미 같은 digest를 가리키면 다시 붙이지 않고 넘어간다(태그 변경 불가 설정이 있어도 재실행이 여기서 되돌려지지 않게. digest를 읽지 못하면 건너뛰지 않고 그대로 붙인다). 이 단계가 실패하면 표시가 없으므로 운영으로 갈 수 없고, 13번으로 되돌린다.
13. 새 판을 올리기 시작한 뒤(8번이 돈 뒤) 어느 단계에서든 실패하면 5번에서 기억한 이전 판으로 100% 되돌리고, 이어서 `cand` 이름표를 지운 뒤 작업은 실패로 끝난다(트래픽을 옮기기 전이면 트래픽은 바뀌지 않는다). 8번에 닿기 전에 관문에서 멈춘 실행(운영의 `staged-` 표시 없음, 마이그레이션 실패)은 이 단계를 건너뛴다. 올린 판이 없는데 운영 서비스에 쓰기를 보내면 손으로 나눈 트래픽을 합치고 지금 쓰는 판의 이름표를 지우기 때문이다. 5번에서 `DEPLOY_ENV` 불일치로 멈춘 경우는 이전 판을 기억하기 전이라 이 단계가 돌지 않는다.

- 트래픽을 `--to-revisions`로 판 이름에 못 박는다. 그래서 "최신 판으로 자동 이동"에 기대지 않는다.
- 이름표 `cand`는 성공한 배포에서는 지우지 않는다(트래픽을 받는 판에 붙어 있어 무해하고 다음 배포가 옮긴다). **실패해 되돌릴 때는 지운다**: Cloud Run 문서에 따르면 판 단위 최소 인스턴스는 트래픽 분배에 들어 있거나 트래픽 이름표가 붙은 판을 계속 켜 둔다(https://docs.cloud.google.com/run/docs/configuring/min-instances, 2026-12-11 확인). 실패한 판이 이름표를 단 채 남으면 트래픽이 0이어도 인스턴스 1대가 살아 있고, 작업 큐 작업자(서버와 같은 프로세스)가 운영 작업을 계속 처리한다. 이름표를 지우고 트래픽이 이전 판으로 돌아가면 그 판은 어느 쪽에도 들지 않아 인스턴스가 내려간다. 판 하나만 최소 인스턴스를 0으로 바꾸는 gcloud 플래그는 찾지 못했다(최소 인스턴스는 새 판을 만드는 설정이다). **[확인 필요]** 인스턴스가 실제로 얼마 만에 0이 되는지, 이름표가 없을 때 `--remove-tags cand`가 오류를 내는지는 실행해 보지 못했다(워크플로는 오류여도 경고만 남기고 계속한다).
- 같은 환경의 배포는 동시에 하나만 돈다(`concurrency`, 도는 것을 끊지 않음). 마이그레이션 도중에 작업이 끊기면 안 되어서다.
- 사용한 gcloud 옵션은 공식 gcloud 문서에서 존재를 확인했다(2026-12-06): `run deploy`의 `--no-traffic`, `--tag`, `--revision-suffix`, `--min-instances`, `--no-cpu-throttling`, `--timeout`, `--session-affinity`, `--service-account`; `run jobs deploy`의 `--command`, `--args`, `--set-secrets`, `--max-retries`, `--task-timeout`; `run jobs execute --wait`; `run services update-traffic --to-revisions`. `run services update-traffic --remove-tags=[TAG,…]`("List of tags to be removed", https://docs.cloud.google.com/sdk/gcloud/reference/run/services/update-traffic), `artifacts docker tags add DOCKER_IMAGE DOCKER_TAG`(`DOCKER_IMAGE`는 태그나 digest로 지정, 별도 플래그 없음, https://docs.cloud.google.com/sdk/gcloud/reference/artifacts/docker/tags/add)는 2026-12-11에 확인했다. 앞의 목록의 출처: https://cloud.google.com/sdk/gcloud/reference/run/deploy, .../run/jobs/deploy, .../run/jobs/execute, .../run/services/update-traffic.
- 시작 확인(startup probe)은 따로 걸지 않았다. 서버는 모든 초기화(DB·Redis·모듈) 뒤에 마지막으로 `listen`하므로 Cloud Run의 기본 포트 확인으로 "뜸"을 알 수 있다. `/health`는 smoke가 본다.

## 5. 되돌리기와 마이그레이션

- **자동**: 위 13번. 이전 판 이름을 기억해 두었다가 트래픽을 되돌리고 `cand` 이름표를 지운다.
- **손으로**: `gcloud run revisions list --service <서비스> --region asia-northeast3`로 판을 보고 `gcloud run services update-traffic <서비스> --region asia-northeast3 --to-revisions <판 이름>=100`. 최신 판으로 되돌아가지 않게 판 이름을 명시한다.
- **마이그레이션은 되돌리지 않는다.** 이미 적용된 마이그레이션은 이전 판이 돌아와도 남는다. 그래서 한 배포에 넣는 마이그레이션은 **옛 코드와 새 코드가 함께 돌아도 되는 모양**이어야 한다(열 추가는 되고, 쓰던 열을 바로 지우거나 이름 바꾸는 것은 두 번에 나눠서). 이전 판이 새 스키마에서 못 돌면 자동 되돌리기가 서비스를 못 살린다.
- 마이그레이션이 실패하면 서비스는 바뀌지 않는다(7단계에서 멈춘다). 실패한 마이그레이션은 `_prisma_migrations`에 실패로 남을 수 있어 다음 배포 전에 사람이 상태를 본다(`prisma migrate status`, `migrate resolve`는 소유자 확인 후 일회성 작업으로).

## 6. 운영 명령(일회성 작업)

`node dist/ops-main.js <명령>`(3번 계획의 운영 CLI)은 이미지 안에 있다. 서버와 같은 환경변수 검사를 거치고 HTTP를 열지 않으며, 작업 큐 작업자는 스스로 끈다.

1. 서비스와 같은 설정의 Cloud Run 작업을 한 번 만든다(소유자 확인 후): 같은 이미지, 같은 실행용 서비스 계정, 같은 비밀값·환경변수, 같은 Redis 연결. 예(이름은 예시):
   ```bash
   gcloud run jobs create cora-api-ops-staging \
     --project <프로젝트> --region asia-northeast3 \
     --image <레지스트리>/cora-api@<digest> \
     --command node --args dist/ops-main.js \
     --service-account <실행용 서비스 계정> \
     --set-secrets <서비스와 같은 값> --max-retries 0
   ```
2. 명령을 돌릴 때마다 인자를 덮어써서 실행하고 결과를 기다린다:
   ```bash
   gcloud run jobs execute cora-api-ops-staging --region asia-northeast3 \
     --args dist/ops-main.js,<명령>,<인자> --wait
   ```
   쉼표가 들어간 인자는 gcloud의 구분자 바꾸기 문법을 쓴다(`gcloud topic escaping`). **[확인 필요]** 실제 명령 목록과 인자 모양은 `node dist/ops-main.js`의 사용법(`api/src/admin/ops/ops-args.ts`)을 따른다.
3. 결과는 작업 실행 로그에서 본다(Cloud Logging). 로그에는 개인정보를 남기지 않는 규칙이 이미 서버에 있다.
4. 새 이미지를 배포한 뒤에는 이 작업의 `--image`도 같은 digest로 갱신한다(`gcloud run jobs update <작업> --image <digest>`). 옛 이미지의 명령 모양이 새 서버와 어긋나지 않게.
5. 운영 DB에는 `yarn test:db`·`yarn test:e2e`·`yarn seed:dev`를 돌리지 않는다(이 일회성 작업으로도).

## 7. 고정한 값과 출처

### 기준 이미지 digest

| 항목 | 값 |
|---|---|
| 이미지 | `node:26-slim` (= `26-trixie-slim`, Debian 13) |
| digest(다중 플랫폼 index) | `sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389` |
| 출처 | Docker Hub 레지스트리 API(`registry-1.docker.io/v2/library/node/manifests/26-slim`의 `Docker-Content-Digest` 헤더). `26-slim`과 `26-trixie-slim`이 같은 digest |
| 확인일 | 2026-12-06 |
| 그 시점 Node | 26.14.0(`nodejs/docker-node`의 `26/trixie-slim/Dockerfile`의 `NODE_VERSION`) |
| 왜 26 | 저장소 `.nvmrc`와 서버 `engines`(`>=26 <27`)가 26이다. 27도 `docker-node`에 있으나 계획의 LTS 기준은 26 |

올리는 법(읽기 전용): 

```bash
token=$(curl -s "https://auth.docker.io/token?service=registry.docker.io&scope=repository:library/node:pull" | sed -E 's/.*"token":"([^"]+)".*/\1/')
curl -sI -H "Authorization: Bearer $token" \
  -H "Accept: application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json" \
  https://registry-1.docker.io/v2/library/node/manifests/26-slim | grep -i docker-content-digest
```

`Dockerfile`의 `FROM` 두 줄을 함께 고친다. digest를 올려도 보안 패치가 자동으로 들어오지는 않는다. 정기적으로(소유자가 정한 주기) 올린다.

### 배포 워크플로의 액션 SHA

`ci.yml`의 SHA 방식(`docs/launch/ci.md` 5장)과 같다. 2026-12-06에 GitHub API로 태그가 가리키는 커밋을 읽어 적었다.

| 액션 | 태그 | 커밋 SHA |
|---|---|---|
| `actions/checkout` | v7.0.1 | `3d3c42e5aac5ba805825da76410c181273ba90b1` |
| `actions/setup-node` | v7.2.0 | `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce` |
| `google-github-actions/auth` | v3.0.0 | `7c6bc770dae815cd3e89ee6cdf493a5fab2cc093` |
| `google-github-actions/setup-gcloud` | v3.0.1 | `aa5489c8933f4cc7a4f7d45035b3b1440c9c10db` |

`google-github-actions/auth`는 최신 릴리스 태그가 `v3`(움직이는 메이저 태그)로 보고되어 `v3.0.0` 고정 태그가 가리키는 커밋을 적었다(`v3`도 같은 커밋). 확인 명령: `gh api repos/<소유자>/<저장소>/git/matching-refs/tags/v3`.

## 8. 호스팅 설정 값

### `TRUST_PROXY_HOPS` (요청 IP)

- 서버는 `X-Forwarded-For`를 이 수만큼만 믿는다(`app.setup.ts`). 보안 로그와 IP별 요청 수 제한이 이 값에 달려 있다. 실제보다 작으면 모든 요청이 호스팅 프록시 한 IP로 보이고(통신사 공용 IP를 쓰는 사용자들이 함께 막힌다), 크면 누구나 IP를 속인다.
- **[확인 필요]** Cloud Run이 `X-Forwarded-For`에 무엇을 몇 개 붙이는지를 Cloud Run 공식 문서에서 찾지 못했다(컨테이너 계약 문서에 이 헤더 설명이 없었다). 참고로 외부 애플리케이션 로드밸런서는 `X-Forwarded-For: [들어온 값,] 클라이언트 IP, 로드밸런서 IP`를 붙인다고 문서가 말한다(https://cloud.google.com/load-balancing/docs/https, 2026-12-06 확인). 이 근거로 시작 값을 잡는다:
  - Cloud Run 기본 주소·도메인 매핑으로 직접 받으면 시작 값 **1**(마지막 값이 클라이언트라고 가정).
  - 외부 로드밸런서를 앞에 두면 시작 값 **2**(클라이언트 IP 뒤에 로드밸런서 IP가 하나 더 붙는다).
- **스테이징에서 실제로 확인해 정한다(9장 Step 5).** 확인은 스테이징 보안 로그의 `ip`가 호스팅 프록시 주소가 아니라 요청한 기기의 공인 IP인지 본다. 아니면 값을 고친다. 이 값이 정해지기 전에는 운영 `ADMIN_WEB_ALLOWED_IPS`(관리자 웹 허용 IP)를 믿지 않는다.

### WebSocket 연결 시간 한도

- WebSocket도 HTTP 요청이라 Cloud Run의 **요청 시간 제한**을 받는다. 기본 5분, 최대 60분(3600초). 넘으면 서버가 끊고, 클라이언트는 다시 연결해야 한다. Cloud Run 문서는 클라이언트가 재연결을 처리해야 하고 가능하면 세션 유지(session affinity)를 쓰라고 한다. 출처: https://cloud.google.com/run/docs/triggering/websockets, https://cloud.google.com/run/docs/configuring/request-timeout, 2026-12-06 확인.
- 배포는 `--timeout 3600`(최대)과 `--session-affinity`를 건다. 요청 시간 문서가 "1에서 3600초"와 "60분보다 작아야 한다"를 모두 말하고 있어 **[확인 필요]** 3600이 거절되면 3540 같은 값으로 낮춘다.
- 앱(5번 계획)은 연결이 끊기면 다시 연결해야 한다. 9장 Step 4에서 스테이징에서 확인한다. 서버의 Socket.IO가 긴 폴링 전송을 쓰면 인스턴스가 여럿일 때 세션 유지가 필요하다. 이 서버는 Redis 어댑터로 인스턴스 간 이벤트를 나누지만, 긴 폴링의 요청 연결 자체는 한 인스턴스에 머물러야 한다. **[확인 필요]** 앱이 WebSocket 전송만 쓰는지 확인하고, 그렇다면 세션 유지는 필요 없다.

### 종료

- 서버는 `SIGTERM`에서 새 요청을 멈추고 DB·큐 작업자를 닫은 뒤 종료 코드 0으로 끝나며, 10초를 넘기면 오류를 남기고 1로 끝난다(`main.ts`의 `SHUTDOWN_TIMEOUT_MS`). **[확인 필요]** Cloud Run이 `SIGTERM`을 보내는지와 종료 유예 시간은 이 확인에서 공식 문서로 읽지 못했다(서버의 10초 상한이 그 유예 시간 안인지 모른다). Step 4가 "교체 중 `/health` 반복 호출에 실패 없음"으로 실측한다.
- 서버는 최소 인스턴스 1과 CPU 항상 할당이어야 작업 큐 작업자와 WebSocket이 요청이 없을 때도 돈다. 워크플로가 `--min-instances 1 --no-cpu-throttling`을 건다.

### 로그에 남는 값

- `DELETE /devices/:token`은 FCM 토큰을 요청 경로에 싣는다. 서버 코드는 토큰을 로그에 넣지 않지만 Cloud Run 요청 로그와 앞단 프록시 로그에는 요청 경로가 그대로 남아 FCM 토큰 원문이 보인다. 토큰만으로는 알림을 보낼 수 없어 위험이 낮다고 보고 받아들인다(최종 검토 M5). 줄이고 싶으면 나중에 `POST /devices/unregister`처럼 본문으로 옮긴다(ConsentGuard 허용 목록·앱·생성 클라이언트를 함께 고친다).

## 9. 남은 단계 (대기: 소유자 준비)

Task 8의 Step 0과 Step 3~5는 소유자가 2장을 마친 뒤에 한다. 그 전에는 할 수 없다. 스테이징은 2.3 "결정됨(소유자 12/6, R26)"의 `ALLOW_FAKE_ADAPTERS`를 환경변수 파일에 넣어야 뜬다(`DEPLOY_ENV=staging`도 같은 파일에 적는다. 워크플로는 맞는지만 확인한다). 운영은 `real` 구현이 없는 키가 있어 아직 뜰 수 없다. 명령마다 소유자 확인을 받는다. 이 이미지는 지금까지 로컬에서도 CI에서도 한 번도 빌드되지 않았다(CI에 `image` 작업이 들어갔고 첫 실행은 push 뒤다).

- **Step 0. 소유자 준비 확인**: 2장 전체, 호스팅·Redis 결정(소유자 결정 7), 도메인, GitHub 환경과 비밀값.
- **Step 3. 스테이징 배포** (소유자 확인 후). 스테이징 환경변수 파일에 `ALLOW_FAKE_ADAPTERS=<2.3에서 fake로 둘 키>`가 있어야 서버가 뜬다(2.3 "결정됨(소유자 12/6, R26)"). `DEPLOY_ENV=staging`도 env 파일에 적는다(워크플로가 덮어쓰지 않고 맞는지만 본다. 운영은 `DEPLOY_ENV=production`이어야 하고 워크플로가 `ALLOW_FAKE_ADAPTERS`를 지운다). 먼저 소유자가 2.1 4번의 `gcloud run deploy`로 스테이징 서비스를 한 번 만든다. 그다음 `main`에 push해 CI가 초록이 된 뒤 자동으로 돈다(`Deploy`에는 손으로 켜는 방법이 없다. 먼저 CI가 성공해야 한다). 통과 기준: 모든 단계 초록(마지막의 "표시 붙이기" 포함), 두 번의 smoke 통과(`GET /me`는 `SMOKE_*`를 채운 뒤). 그 뒤 레지스트리에 `cora-api:staged-<SHA>` 태그가 생겼는지 본다. 이것이 운영 배포의 전제다. 운영 태그는 스테이징 Deploy가 초록인 가장 최근 `main` 커밋에 단다. 대기 중 취소된 옛 커밋의 스테이징 실행을 다시 돌려 표시를 얻지 않는다(스테이징이 더 새 마이그레이션 위에서 옛 코드로 돈다).
- **Step 4. 종료 확인**: 배포로 판이 바뀌는 동안 다른 터미널에서 `/health`를 반복 호출(예: 0.2초 간격으로 `curl -s -o /dev/null -w '%{http_code}\n' <주소>/health`)해 실패(0, 5xx)가 없는지. 스테이징 WebSocket 연결을 연 채로 새 판을 배포해, 연결이 끊긴 뒤 앱이 다시 연결하는지.
- **Step 5. 요청 IP 확인(Review Focus 1)**: 스테이징 보안 로그의 `ip`가 요청한 기기의 공인 IP인지 본다. 프록시 주소로 보이면 `TRUST_PROXY_HOPS`를 고쳐 다시 배포한다. 결과와 최종 값을 8장에 적는다.

| 날짜 | 환경 | 단계 | 결과 |
|---|---|---|---|
| (대기) | 스테이징 | Step 3 배포, smoke | 소유자 준비 대기 |
| (대기) | 스테이징 | Step 4 종료 확인 | 소유자 준비 대기 |
| (대기) | 스테이징 | Step 5 요청 IP | 소유자 준비 대기 |
| (대기) | 운영 | 첫 태그 배포 | 소유자 준비 대기 |

## 10. 확인 필요 모음

1. 첫 CI의 `image` 작업 결과(로컬에서 이미지를 빌드하지 않았다). 특히 빌드 단계에서 개발 의존성을 지운 뒤에도 Prisma 엔진이 남는지(`check-image.sh`의 `prisma --version` 확인이 네트워크 없이 통과하는지), `npm install --global yarn@1.22.22`가 되는지.
2. Cloud Run의 `X-Forwarded-For` 구성(`TRUST_PROXY_HOPS`의 시작 값 1 또는 2). 스테이징 Step 5에서 실측.
3. 요청 시간 제한 3600초의 허용 여부(문서 모순), 앱의 WebSocket 전송 방식과 세션 유지 필요 여부.
4. Cloud Run 종료 유예 시간(기본값을 문서에서 읽지 못함).
5. 관리형 Redis 상품의 TLS 서버 인증서(자체 CA 여부), 지속성(AOF/RDB), `noeviction` 지원, Cloud Run에서의 사설 연결 방법.
6. Supabase 테스트 번호로 토큰을 받는 REST 호출(`POST /auth/v1/otp`, `POST /auth/v1/verify`의 본문 모양)과 `GET /me`가 처음 로그인한 사용자에 200을 주는지. `smoke.ts`의 두 호출(`otp`로 번호 요청 → `verify`에 `type: sms`, 번호, 고정 인증번호)은 `docs/integrations/supabase-auth.md`의 흐름(`signInWithOtp` → `verifyOTP`)을 REST로 옮긴 것이고, 경로와 본문 이름은 Supabase REST 문서로 따로 확인하지 못했다. 로컬 가짜 서버로만 시험했고 실제 Supabase에는 부른 적이 없다. 스테이징에서 처음 돌릴 때 확인하고 틀리면 고친다.
7. 소유자가 고를 것: 프로젝트를 환경별로 나눌지, WIF 풀 구성, 도메인 연결 방식, `SMOKE_TEST_*`를 운영에 넣을지.
8. 운영 명령을 일회성 작업으로 돌릴 때 쉼표가 있는 인자의 gcloud 이스케이프.
9. CI의 `supply-chain` 작업이 지금 높음 취약점 때문에 실패한다(`docs/launch/ci.md` 6장). 스테이징 배포는 `main`의 CI가 성공해야 시작하므로, 그 의존성을 올리기 전에는 스테이징 자동 배포가 시작하지 않는다.
10. 스테이징의 `staged-<SHA>` 태그 붙이기가 스테이징 배포용 계정의 Writer 권한으로 되는지(2.1 3번 ①). 첫 스테이징 배포에서 확인한다.
11. 실패한 판의 인스턴스가 이름표를 지운 뒤 실제로 내려가는지, 없는 이름표에 `--remove-tags cand`가 오류인지(4장). 첫 실패 실행에서 판 목록으로 확인한다. 의도적으로 실패를 만들어 확인하는 일은 소유자 확인 후에만 한다.
12. 소유자가 고를 것(P2-13): **작업자를 트래픽이 새 판으로 옮겨진 뒤에만 켜는 방식**(지금은 새 판이 트래픽 0일 때도 작업 큐 작업자가 돈다. 실패한 판이 이름표를 지운 뒤에도 유휴 인스턴스가 내려갈 때까지 작업자가 돌 수 있다. 확실히 멈춰야 하면 소유자 확인 후 손으로 실패한 판을 삭제한다: `gcloud run revisions delete <판>`. 되돌리기 어려워 워크플로에는 넣지 않았다), Artifact Registry 저장소의 태그 변경 불가(immutable tags) 설정으로 `staged-` 표시를 한 번 붙으면 옮길 수 없게 할지(켜면 이미 표시된 커밋의 스테이징을 재실행할 때 `tags add`가 같은 태그를 다시 붙이다 오류가 날 수 있다. 같은 digest에 같은 태그를 다시 붙일 때의 동작은 문서에서 확인하지 못했다. 그래서 표시 단계(12번)가 이미 같은 digest를 가리키면 건너뛰게 해 두었다. 다만 digest를 읽는 `images describe --format='value(image_summary.digest)'`의 필드 이름은 첫 재실행에서 확인해야 한다. 못 읽으면 건너뛰지 않고 그대로 `tags add`를 한다).
13. 소유자가 할 것(P2-13 수정 1회차): 2.1 6번의 WIF 속성 매핑과 환경별 `principalSet` 바인딩, 2.5의 배포 브랜치·태그 제한. 둘 다 원격 설정이고 `launch-checklist.md`의 배포 환경 줄에 올렸다.
