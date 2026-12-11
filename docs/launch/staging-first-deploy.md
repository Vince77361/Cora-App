# 스테이징 서버 첫 배포: 손으로 하는 순서

Meta 제출용 APK가 붙을 스테이징 서버를 소유자가 처음 한 번 손으로 띄우는 순서다. 위에서부터 따라 한다. 설명이 더 필요하면 `docs/launch/deploy.md`(2장 준비물, 3장 이미지, 8장 `TRUST_PROXY_HOPS`)를 본다.

- 결정(소유자 12/12): Supabase는 개발 프로젝트(`api/seed/dev-project.json`의 `projectRef`)를 같이 쓴다. Redis는 Upstash. 첫 배포는 `gcloud`로 손으로 한다. GitHub 자동 배포(WIF, GitHub 환경)는 Meta 제출 뒤로 미룬다. 외부 계정은 교수님 계정이고 가입·설정은 소유자가 직접 한다. 지역은 `asia-northeast3`.
- 추가 결정(소유자 12/12): 심사 로그인은 Supabase 테스트 번호와 고정 인증번호(`AUTH_ADAPTER=real`)로 한다(10장). 앱은 `CORA_ENV=prod`로 빌드한다(11장). `PAYOUT_ACCOUNT_KEY`는 스테이징용 새 키를 쓴다(4장). 심사에서는 인스타그램 연결도 실제로 동작해야 하는데 실제 어댑터가 아직 없어 별도 작업으로 만든다(5장 끝의 자리).
- 이 문서에는 비밀값을 적지 않는다. 이름과 값의 출처만 적는다. 명령은 아직 한 번도 실행해 보지 않았다.
- **[확인 필요]**는 공식 문서로 확인하지 못한 곳이다. 확인한 명령과 수치의 출처는 맨 아래 "출처"에 모았다(확인일 2026-12-12).
- 여기서 만드는 파일(`env.staging.yaml`, `gcloudignore`)은 저장소 밖 `~/cora-staging/`에 둔다. 커밋하지 않는다.
- 원격(GCP, Upstash, Supabase 대시보드)에 영향을 주는 명령은 모두 소유자가 직접 실행한다.

## 0. 먼저 알아 둘 것

1. 스테이징 서버는 개발 DB를 그대로 쓴다. `yarn seed:dev`를 돌리면 스테이징 서버의 데이터(심사 계정이 만든 것 포함)도 지워질 수 있다(`api/seed/README.md`: 시드를 돌릴 때마다 0001·0003~0007 계정의 지원·제안·시리즈를 지운다). Meta 심사 기간에는 시드를 돌리지 않는다. 같은 이유로 **로컬 개발 서버를 개발 DB에 붙여 켜지 않는다.** 로컬 서버와 스테이징 서버가 각자 작업 큐 작업자를 돌려(로컬 Redis, Upstash) 하루 반복 작업(`instagram-followers-refresh`, `sns-token-refresh`)이 같은 행에 두 번 돈다.
2. 스테이징도 `NODE_ENV=production`이라 `DEPLOY_ENV=staging`과 `ALLOW_FAKE_ADAPTERS`가 있어야 뜬다(`api/src/core/config/env.ts`, `api/src/core/integrations/assert-no-fakes.ts`). 결제·송금·조회수·인스타그램·SMS의 `real` 구현은 아직 없으므로 **이 문서대로 띄운 서버는 이 기능들이 가짜로 돈다.** 심사에서는 인스타그램 연결이 실제로 동작해야 하므로 실제 어댑터를 따로 만든 뒤 5장 끝의 자리에 따라 바꾼다. 결제는 심사 범위가 아니라면 가짜로 둔다(소유자 확인).
3. 이 문서의 모든 gcloud·Upstash·Supabase 설정은 소유자가 직접 한다.
4. **gcloud 설치(소유자 승인 필요).** 이 Mac에는 gcloud가 없다(`/opt/homebrew/bin`, `/usr/local/bin`, `~/google-cloud-sdk` 확인). 설치는 디스크를 쓰는 도구라 **설치 전에 소유자 승인을 받는다**(CLAUDE.md의 "디스크를 많이 쓰는 도구는 소유자에게 묻는다"). 승인하면 소유자가 설치하고 확인한다.

```bash
brew install --cask google-cloud-sdk   # 설치 방법은 Homebrew 기준 [확인 필요: 공식 설치 안내와 같은지, 차지하는 디스크 용량]
gcloud --version
```

   설치 방법은 공식 안내(https://docs.cloud.google.com/sdk/docs/install)를 따라도 된다. 이 문서는 그 페이지를 읽지 못했다 **[확인 필요]**.
5. 아래 셸 변수를 한 터미널에서 계속 쓴다. 값은 소유자가 채운다.

```bash
export PROJECT=<GCP 프로젝트 ID>
export REGION=asia-northeast3
export REPO=cora                         # Artifact Registry 저장소 이름
export SERVICE=cora-api-staging          # Cloud Run 서비스 이름
export RUNTIME_SA=cora-api-staging-run   # 실행용 서비스 계정 이름(@ 앞부분)
mkdir -p ~/cora-staging
```

## 1. GCP 프로젝트와 켤 API

1. 교수님 계정의 GCP 콘솔에서 프로젝트를 하나 만든다(결제 계정을 연결한다). 이미 있으면 그것을 쓴다. 프로젝트 ID를 위 `PROJECT`에 넣는다. **이 프로젝트가 개인 계정인지 학교·기관(조직) 계정에 속하는지 먼저 확인한다.** 조직에 속하면 빌드 계정 권한(2장)과 공개 접근(7장)이 조직 정책에 막힐 수 있다.
2. `gcloud`에 로그인하고 프로젝트를 고른다.

```bash
gcloud auth login
gcloud config set project "$PROJECT"
```

3. 켤 API 다섯: Cloud Run(`run.googleapis.com`), Artifact Registry(`artifactregistry.googleapis.com`), Cloud Build(`cloudbuild.googleapis.com`), Secret Manager(`secretmanager.googleapis.com`), Compute Engine(`compute.googleapis.com`). 이미지는 Cloud Build가 만들므로 로컬 Docker는 쓰지 않는다. Compute Engine을 켜는 이유: 새 프로젝트의 Cloud Build는 Compute Engine 기본 서비스 계정으로 빌드한다(공식 문서). 이 API가 꺼져 있으면 그 계정이 없을 수 있다 **[확인 필요: 꼭 필요한지]**.

```bash
gcloud services enable run.googleapis.com artifactregistry.googleapis.com \
  cloudbuild.googleapis.com secretmanager.googleapis.com compute.googleapis.com
```

`gcloud services enable`은 공식 문서에서 확인했다. 서비스 이름 다섯 개는 문서에 목록이 없어 **[확인 필요]**다. 틀리면 명령이 오류로 알려 준다.

## 2. Artifact Registry 저장소와 실행용 서비스 계정

```bash
# 이미지 저장소(Docker 형식, 서울)
gcloud artifacts repositories create "$REPO" \
  --repository-format=docker --location="$REGION" \
  --description="Cora 서버 이미지"

# 실행용 서비스 계정: 서비스가 이 계정으로 돈다. 아래 4장에서 비밀값 읽기 권한만 준다.
gcloud iam service-accounts create "$RUNTIME_SA" \
  --display-name="Cora 스테이징 실행용"
```

- `repositories create`의 플래그는 공식 문서로 확인했다. `iam service-accounts create`는 문서를 따로 읽지 않았다 **[확인 필요]**.
- 실행용 계정에는 **비밀값 접근 권한(`Secret Manager Secret Accessor`)만** 준다(4장). 프로젝트 전체 역할은 주지 않는다. 같은 프로젝트의 Artifact Registry 이미지는 Cloud Run이 받아 오므로 이 계정에 저장소 권한을 줄 필요가 없다 **[확인 필요: 같은 프로젝트면 추가 권한이 필요 없는지]**.
- **Cloud Build 빌드 계정 권한(6장 전에 소유자가 확인).** 새 프로젝트의 Cloud Build는 Compute Engine 기본 서비스 계정으로 빌드하고, 조직 정책(`iam.automaticIamGrantsForDefaultServiceAccounts`)이 있으면 이 계정에 Editor 역할이 붙지 않는다(공식: https://docs.cloud.google.com/build/docs/cloud-build-service-account-updates). 그러면 이미지를 올리기 전, 소스 읽기나 로그 쓰기에서 먼저 막힐 수 있다.
  1. 빌드 계정을 확인한다: `gcloud builds get-default-service-account`.
  2. 6장 빌드가 "권한 없음"이나 "서비스 계정이 없음"으로 실패하면 그 계정에 `roles/cloudbuild.builds.builder`(빌드 소스 읽기, 로그, Artifact Registry 올리기를 포함하는 역할)를 준다. 프로젝트에 한 번 준다: `gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:<위 계정>" --role=roles/cloudbuild.builds.builder`. 이 역할이 필요한 권한을 모두 포함하는지, 최소 권한인 `roles/artifactregistry.writer`만으로 되는지는 **[확인 필요]**다. 공식 빌드 안내는 `Artifact Registry Administrator`, `Logs Writer`, `Storage Object User` 등을 든다.
  3. 같은 계정이 없다는 오류가 나면 1장의 `compute.googleapis.com`이 켜졌는지 본다.

## 3. Upstash Redis

작업 큐(BullMQ), 요청 수 제한 저장소, Socket.IO 어댑터가 `REDIS_URL` 하나를 같이 쓴다. 서버 코드는 `rediss://` 주소를 세 곳 모두 그대로 받는다(`api/src/core/jobs/redis-connection.ts`가 `rediss:`면 TLS를 켠다).

1. Upstash 콘솔(교수님 계정)에서 Redis 데이터베이스를 만든다(Redis 탭의 `Create Database`).
2. **지역**: Cloud Run과 가까운 곳을 고른다. 서울이 있으면 서울, 없으면 도쿄. Upstash 문서에는 지역 목록이 없다 **[확인 필요: 서울 제공 여부는 콘솔의 지역 선택에서 본다]**.
3. **eviction(밀어내기)은 켜지 않는다.** Upstash는 기본이 꺼짐이고, 꺼져 있으면 데이터가 가득 찼을 때 쓰기를 거부한다(키를 몰래 지우지 않는다). BullMQ 문서가 요구하는 `noeviction`과 같은 동작이지만 Upstash 문서가 `noeviction`이라는 이름을 쓰지는 않는다. 생성 화면에서 `Eviction` 체크 상자를 켜지 않는다.
4. **TLS**: 모든 Upstash 데이터베이스가 기본으로 켜져 있고 끌 수 없다. 접속 주소는 `rediss://default:<토큰>@<엔드포인트>:<포트>` 모양이다(토큰이 곧 비밀번호). 포트는 콘솔의 값을 쓴다.
5. **지속성**: BullMQ 문서는 지속성(AOF)을 권장한다. Upstash가 데이터를 디스크에 남기는 방식과 등급별 차이는 확인하지 못했다 **[확인 필요]**.
6. **무료 등급과 BullMQ [확인 필요]**
   - Upstash 가격 페이지의 무료 등급: 월 명령 50만 건, 데이터 250MB, 월 대역폭 10GB, 데이터베이스 1개, 초당 명령 1만. 초과 시 동작(차단인지 과금인지)은 확인하지 못했다.
   - 이 서버는 작업 큐 작업자 1개가 최소 인스턴스 1(항상 켜짐)에서 돈다. BullMQ는 일이 없어도 기본 5초마다 명령 하나를 보낸다(BullMQ 토론과 Upstash 문서: "BullMQ accesses Redis regularly, even when there is no queue activity"). 하루 약 17,000건, 한 달 약 52만 건으로 **작업자 하나만으로 무료 50만 건을 넘길 가능성이 크다**(이 계산은 내가 한 추정이다). 요청 수 제한 저장소와 Socket.IO 연결의 명령은 따로 더해진다. Upstash는 BullMQ 용도에 고정 요금제(Fixed)를 권한다.
   - 빈 상태의 BullMQ 명령을 요금에 세는지는 자료마다 말이 달라 확인하지 못했다.
   - 가격 페이지 기준 대안: 사용량 기준(Pay as you go) 100K 명령당 $0.20, 고정 250MB 월 $10(명령 무제한). 어느 쪽으로 할지는 소유자가 정한다(교수님 계정의 결제). 코드에서 `drainDelay`를 늘려 명령 수를 줄이는 방법도 있으나 코드 변경이라 이 문서의 범위 밖이다.
7. 접속 주소(`rediss://...`)를 4장 `cora-staging-redis-url` 비밀값에 넣는다. 화면, 채팅, 커밋에 적지 않는다.

## 4. Secret Manager 비밀값

이름은 `cora-staging-<키를 소문자·하이픈으로>`다(`deploy.md` 2.3의 제안). **값은 이 문서에 없다.** 값을 입력할 때 화면에 나오지 않도록 아래 함수를 쓴다.

| 비밀 이름 | 환경변수 | 값의 출처 | 필수 근거(`env.ts`) |
|---|---|---|---|
| `cora-staging-database-url` | `DATABASE_URL` | 개발 `api/.env`의 `DATABASE_URL`과 같은 값: 트랜잭션 풀러(6543), `?pgbouncer=true&schema=public`. `TEST_*`로 시작하는 키가 아니다. 또는 Supabase 대시보드 Connect → Transaction pooler | 비면 시작 거부 |
| `cora-staging-direct-url` | `DIRECT_URL` | 개발 `api/.env`의 `DIRECT_URL`: 세션 풀러(5432), `?schema=public` | 비면 시작 거부 |
| `cora-staging-supabase-service-role-key` | `SUPABASE_SERVICE_ROLE_KEY` | 개발 Supabase 대시보드 Project Settings → API Keys의 service_role 키(개발 `api/.env`와 같은 값) | `NODE_ENV=production`이면 필수 |
| `cora-staging-redis-url` | `REDIS_URL` | 3장 Upstash의 `rediss://...` 주소 | `NODE_ENV=production`이면 필수(개발 기본값이 없다) |
| `cora-staging-payout-account-key` | `PAYOUT_ACCOUNT_KEY` | 새로 만든다: `openssl rand -base64 32`(아래 명령) | `NODE_ENV=production`이면 필수, 32바이트 base64(끝이 `=`인 44자) |
| `cora-staging-payment-webhook-secret` | `PAYMENT_WEBHOOK_SECRET` | 새로 만든다: `openssl rand -base64 32` | `NODE_ENV=production`이면 필수, 32자 이상 |

선택 비밀(첫 배포에는 없어도 뜬다):

- `SEND_SMS_HOOK_SECRET`: 10장 참고. `SMS_ADAPTER=fake`면 비어도 서버가 뜬다.
- `SENTRY_DSN`: `DEPLOY_ENV=staging`이면 비어도 뜨고 시작 때 경고만 남는다.
- `SNS_TOKEN_KEY`: `SNS_PLATFORMS_ENABLED`가 비어 있으면 필요 없다. 이 서버는 비워 둔다.
- `FCM_SERVICE_ACCOUNT_JSON`, `RESEND_API_KEY`, `NAVER_SEARCH_CLIENT_ID`, `NAVER_SEARCH_CLIENT_SECRET`: 해당 어댑터를 `real`로 둘 때만 필요하다. 5장 견본은 셋 다 `fake`라 필요 없다.

```bash
# 값을 입력받아 비밀값으로 만든다(화면에 보이지 않는다). 한 줄 값만 넣는다.
create_secret() {
  printf '%s 값: ' "$1"; read -rs v; echo
  printf '%s' "$v" | gcloud secrets create "$1" --data-file=- --replication-policy=automatic
  unset v
}
create_secret cora-staging-database-url
create_secret cora-staging-direct-url
create_secret cora-staging-supabase-service-role-key
create_secret cora-staging-redis-url

# 새로 만드는 두 개는 값이 화면에 나오지 않게 바로 넣는다
openssl rand -base64 32 | tr -d '\n' | gcloud secrets create cora-staging-payout-account-key --data-file=- --replication-policy=automatic
openssl rand -base64 32 | tr -d '\n' | gcloud secrets create cora-staging-payment-webhook-secret --data-file=- --replication-policy=automatic

# 실행용 계정에 비밀값 읽기 권한만 준다(비밀값마다)
for s in cora-staging-database-url cora-staging-direct-url cora-staging-supabase-service-role-key \
         cora-staging-redis-url cora-staging-payout-account-key cora-staging-payment-webhook-secret; do
  gcloud secrets add-iam-policy-binding "$s" \
    --member="serviceAccount:$RUNTIME_SA@$PROJECT.iam.gserviceaccount.com" \
    --role=roles/secretmanager.secretAccessor
done
```

- `secrets create --data-file=-`(표준입력), `secrets add-iam-policy-binding --member --role`, `secretmanager.secretAccessor`는 공식 문서로 확인했다. 읽기 전용 입력 `read -rs`는 zsh·bash에서 같다 **[확인 필요: 소유자 셸에서 값이 안 보이는지 한 번 확인]**.
- **개발 키를 개발 `api/.env`에서 옮길 때**: 소유자가 직접 열어 복사한다(에이전트는 `.env`를 읽지 않는다). 따옴표는 빼고 값만 붙여 넣는다.
- 스테이징과 개발이 같은 DB를 쓰므로 서비스 역할 키와 DB 주소는 개발과 같은 값이다. 스테이징 서버가 개발 프로젝트의 서비스 역할 키(모든 RLS 우회)를 갖게 된다는 뜻이다. 소유자 결정(12/12)에 따른 것이다.
- **`PAYOUT_ACCOUNT_KEY`는 스테이징용 새 키를 쓴다**(소유자 결정 12/12). 위 `openssl` 명령이 새 키를 만든다. 개발 `api/.env`의 키를 복사하지 않는다(`deploy.md` 2.3의 "키 하나를 환경 둘이 나눠 쓰지 않는다"). 결과: 개발 서버가 개발 DB에 암호화해 저장한 계좌번호는 스테이징 서버가 풀지 못하고, 스테이징이 저장한 계좌번호도 개발 서버가 풀지 못한다(같은 DB를 쓰기 때문). 결제·송금이 가짜라 심사에는 영향이 없다.
- 값 중 틀린 것을 고칠 때는 `gcloud secrets versions add <이름> --data-file=-`로 새 버전을 올리고 서비스를 다시 배포한다. 환경변수로 붙인 비밀은 인스턴스가 시작할 때 읽으므로(공식: https://docs.cloud.google.com/run/docs/configuring/services/secrets) 이미 떠 있는 판은 새 버전을 읽지 않는다. 또 `:latest`는 다시 배포할 때마다 그 시점의 최신 버전을 읽는다. 공식 문서는 버전 번호를 고정하라고 권하므로, 첫 배포 뒤 안정되면 `:latest` 대신 번호를 쓰는 것을 고려한다.

## 5. `env.staging.yaml` 견본

일반 환경변수 파일이다. 키 이름과 비밀이 아닌 값만 둔다. **`~/cora-staging/env.staging.yaml`에 저장하고 커밋하지 않는다.** 4장의 비밀값 이름(`DATABASE_URL` 등)을 여기에 적지 않는다(같은 이름이 둘이면 배포가 거부된다 **[확인 필요]**). `PORT`는 Cloud Run이 정해 주므로 적지 않는다(서버가 `PORT`를 읽는다).

```yaml
# 스테이징도 NODE_ENV=production이다. 스테이징과 운영은 DEPLOY_ENV로 가른다.
NODE_ENV: "production"
DEPLOY_ENV: "staging"

# Cloud Run 기본 주소(*.run.app)로 직접 받으면 시작 값 1(deploy.md 8장). 실제 값은 첫 배포 뒤 확인한다.
TRUST_PROXY_HOPS: "1"

# 개발 프로젝트 주소: https://<api/seed/dev-project.json의 projectRef>.supabase.co (https여야 한다)
SUPABASE_URL: "https://<project-ref>.supabase.co"

# NODE_ENV=production이면 필수인 일반 값
OPERATOR_EMAIL: "<운영자 알림 받을 메일, 쉼표로 여러 개>"
TERMS_VERSION: "<영문·숫자·점·밑줄·하이픈 1~32자, 예: 2026-12-12>"
PRIVACY_VERSION: "<위와 같은 모양>"

# 관리자 웹은 끈다(켜면 ADMIN_WEB_ALLOWED_IPS와 ADMIN_TOTP_KEY가 필요하다)
ADMIN_WEB_ENABLED: "off"

# --- 어댑터: real 구현이 있고 따로 계정이 필요 없는 것만 real ---
STORE_LINK_ADAPTER: "real"       # 공개 페이지의 Open Graph만 읽는다. 키 없음
BLOG_FEED_ADAPTER: "real"        # 네이버 블로그 RSS. 키 없음
AUTH_ADMIN_ADAPTER: "real"       # 회원 탈퇴 시 Supabase 계정 삭제. 서비스 역할 키를 쓴다(이미 있음)

# --- real 구현이 아직 없는 키: fake로 두고 아래 ALLOW_FAKE_ADAPTERS에 적는다 ---
PAYMENT_ADAPTER: "fake"
PAYOUT_ADAPTER: "fake"
VIEW_COUNT_ADAPTER: "fake"
INSTAGRAM_ADAPTER: "fake"
PLATFORM_METRICS_ADAPTER: "fake"
SNS_CONNECT_ADAPTER: "fake"
POST_PLACE_REF_ADAPTER: "fake"
SMS_ADAPTER: "fake"

# --- real 구현은 있지만 외부 계정이 필요해 첫 배포에서는 fake로 둔 키(소유자 결정, 아래 참고) ---
PUSH_ADAPTER: "fake"             # real은 FCM 서비스 계정 키가 필요하고, 앱에 푸시 SDK가 아직 없다(app/lib/main.dart 주석)
OPERATOR_ALERT_ADAPTER: "fake"   # real은 Resend 계정·인증된 도메인이 필요하다
PLACE_SEARCH_ADAPTER: "fake"     # real은 네이버 검색 API 키가 필요하다

# fake를 허용할 키 이름(쉼표 구분). 목록 밖의 fake는 서버가 시작을 거부한다. 오타도 거부한다.
ALLOW_FAKE_ADAPTERS: "PAYMENT_ADAPTER,PAYOUT_ADAPTER,VIEW_COUNT_ADAPTER,INSTAGRAM_ADAPTER,PLATFORM_METRICS_ADAPTER,SNS_CONNECT_ADAPTER,POST_PLACE_REF_ADAPTER,SMS_ADAPTER,PUSH_ADAPTER,OPERATOR_ALERT_ADAPTER,PLACE_SEARCH_ADAPTER"
```

- 어댑터 키 열두 개 + `PUSH_ADAPTER`, `STORE_LINK_ADAPTER`는 `NODE_ENV=production`에서 값이 없으면 시작을 거부하므로 모두 적었다(`env.ts`의 `DEV_DEFAULT_ADAPTER_KEYS`는 운영이 아닐 때만 기본값을 채운다. `PUSH_ADAPTER`·`STORE_LINK_ADAPTER`는 개발에도 기본값이 없다).
- real 구현이 없는 키 여덟 개의 근거: `api/src/core/integrations/integrations.module.ts`에서 `real`이 "아직 구현되지 않았어요"로 끝나는 곳(결제, 송금, 조회수, 인스타그램, SNS 지표, SNS 연결, 게시글 장소, SMS).
- 장소 검색·푸시·운영자 알림을 `real`로 바꾸려면 해당 계정과 비밀값을 4장에 더하고 그 키를 `ALLOW_FAKE_ADAPTERS`에서 뺀다(`deploy.md` 2.3 표).
- `TERMS_VERSION`·`PRIVACY_VERSION`: 서버는 동의 기록이 현재 버전과 정확히 같아야 동의로 본다. 개발 서버(비면 `dev-1`)와 값이 다르면 두 서버를 오가는 계정은 서로 다시 동의를 요구받는다. 심사 계정은 새 계정이라 영향이 없다. 개발과 맞출지는 소유자가 정한다.
- 선택 값: `API_PUBLIC_BASE_URL`(Meta 데이터 삭제 콜백 주소의 앞부분)은 비어도 뜬다. 서비스 주소를 안 뒤에 채운다.
- 이 파일을 `.env`처럼 커밋하지 않는다. 저장소 밖 `~/cora-staging/`에 둔다.

### 인스타그램 실제 연결 (별도 작업 뒤에 바꿀 자리)

심사에서는 인스타그램 연결이 실제로 동작해야 한다(소유자 결정 12/12). 지금은 실제 어댑터가 없어 위 견본처럼 `fake`다. **인스타그램 실제 연결은 별도 작업 뒤, 이 파일의 `SNS_CONNECT_ADAPTER`, `INSTAGRAM_ADAPTER`, `PLATFORM_METRICS_ADAPTER` 등을 `real`로 바꾼다.** 그때 할 일(별도 작업이 정한다. 아래는 자리만이다):

- 바꾼 키를 `ALLOW_FAKE_ADAPTERS`에서 뺀다. `real`인 키는 허용 목록에 없어야 한다.
- 켜 둘 플랫폼 `SNS_PLATFORMS_ENABLED`와, 비어 있지 않으면 필요한 `SNS_TOKEN_KEY`(새 키, `PAYOUT_ACCOUNT_KEY`와 다른 값), Meta 앱 키(`META_APP_ID` 등), `SNS_OAUTH_REDIRECT_BASE_URL`, `API_PUBLIC_BASE_URL`을 4장·5장에 더한다(키 이름은 `api/.env.example`).
- 새 이미지를 6장으로 다시 빌드해 7장 명령(비밀 추가는 `--update-secrets`)으로 배포한다.
- 어느 키가 어떤 값이 되는지는 그 작업의 문서를 따른다 **[확인 필요]**.

## 6. 이미지 빌드 (Cloud Build)

`api/Dockerfile`이 있는 `api/` 폴더를 빌드 문맥으로 올린다. 태그는 커밋 SHA다(`deploy.md`와 같은 `cora-api:<SHA>`).

**먼저 올라가는 파일을 거른다.** `api/`에는 `.gitignore`도 `.gcloudignore`도 없어서 그냥 올리면 `api/.env`와 `node_modules`(약 700MB)가 Cloud Storage 임시 버킷으로 올라간다. `api/.dockerignore`는 이미지 안으로 들어가는 것만 거르고 업로드는 거르지 않는다. 그래서 `--ignore-file`로 올릴 파일을 따로 정한다. **`Dockerfile`과 `.dockerignore`는 빼면 안 된다.**

```bash
cat > ~/cora-staging/gcloudignore <<'EOF'
.env
.env.*
**/.env
**/.env.*
node_modules
dist
coverage
seed
test
scripts
.omc
.git
EOF
```

```bash
cd /Users/vincelee/Desktop/Cora-App          # 저장소 루트
git status --short api                        # 비어 있어야 한다(작업 중인 파일이 이미지에 섞이지 않게)
export SHA=$(git rev-parse HEAD)
export IMAGE="$REGION-docker.pkg.dev/$PROJECT/$REPO/cora-api:$SHA"

gcloud builds submit api \
  --region="$REGION" \
  --tag="$IMAGE" \
  --ignore-file="$HOME/cora-staging/gcloudignore" \
  --timeout=20m
```

- 시작할 때 `Creating temporary archive of N file(s) totalling X`가 나온다. **X가 수 MB(수십 MB 미만)인지 본다.** 수백 MB면 거르기가 안 된 것이니 Ctrl-C로 멈추고 `gcloudignore`를 고친다. `--ignore-file`이 경로를 무엇에 대한 상대 경로로 읽는지는 공식 문서에 없다(절대 경로로 적었다) **[확인 필요]**. **거르기가 안 된 채 올라갔다면 `api/.env`가 소스 임시 버킷(`gs://<프로젝트>_cloudbuild/source`)에 올라갔을 수 있다.** 그 압축 파일을 소유자가 콘솔에서 지우고, 개발 `api/.env`의 비밀(서비스 역할 키, DB 비밀번호)을 바꾸는 것을 고려한다 **[확인 필요: 버킷 이름은 `--gcs-source-staging-dir` 기본값에서 가져왔다]**.
- `--tag`는 소스에 Dockerfile이 있어야 하고(있다), `--region`은 Cloud Build 지역이다. `asia-northeast3`은 Cloud Build 지원 지역 목록에 있다. **새 프로젝트에서 이 지역 빌드가 `FAILED_PRECONDITION: due to quota restrictions, Cloud Build cannot run builds in this region`으로 거절됐다는 사용자 보고가 있다**(공식 설명은 찾지 못했다). 그 오류가 나면 `--region="$REGION"` 줄만 빼고(global) 다시 실행한다. 이미지는 그대로 서울 Artifact Registry에 올라간다(`--tag`의 주소가 정한다). 빌드 안에서 `node:26-slim`(digest 고정)을 Docker Hub에서 받고 `yarn install`, `yarn build`를 한다(`api/Dockerfile`).
- 끝나면 `STATUS: SUCCESS`가 나와야 한다. 실패하면 로그를 보고 고친다. 같은 실패가 2~3번 반복되면 멈추고 알린다.
- 이미지 확인: `gcloud artifacts docker images list "$REGION-docker.pkg.dev/$PROJECT/$REPO"` **[확인 필요: 명령과 출력은 공식 문서로 읽지 않았다]**.
- `scripts/check-image.sh`(비루트, 비밀 파일 없음 등 내용 확인)는 로컬 Docker가 필요해 여기서 돌리지 않는다. CI의 `image` 작업이 같은 확인을 한다.
- 빌드가 권한 오류로 실패하면 2장의 "Cloud Build 빌드 계정 권한"을 따른다.

## 7. 서비스 만들기 (`gcloud run deploy`)

`deploy.md` 2.1 4번과 같은 옵션이고, 이미지만 `hello` 견본이 아니라 6장의 진짜 이미지다. 이후 배포가 비밀값을 이어받으므로 이 명령에서 한 번 모두 붙인다.

```bash
gcloud run deploy "$SERVICE" \
  --project "$PROJECT" --region "$REGION" \
  --image "$IMAGE" \
  --service-account "$RUNTIME_SA@$PROJECT.iam.gserviceaccount.com" \
  --env-vars-file "$HOME/cora-staging/env.staging.yaml" \
  --set-secrets DATABASE_URL=cora-staging-database-url:latest,DIRECT_URL=cora-staging-direct-url:latest,SUPABASE_SERVICE_ROLE_KEY=cora-staging-supabase-service-role-key:latest,REDIS_URL=cora-staging-redis-url:latest,PAYOUT_ACCOUNT_KEY=cora-staging-payout-account-key:latest,PAYMENT_WEBHOOK_SECRET=cora-staging-payment-webhook-secret:latest \
  --min-instances 1 --no-cpu-throttling --timeout 3600 --session-affinity \
  --allow-unauthenticated
```

- 플래그는 모두 `gcloud run deploy` 공식 문서로 확인했다. 두 가지는 이 명령이 **통째로 바꾼다**는 점에 주의한다: `--env-vars-file`은 기존 환경변수를 모두 지우고 파일 내용으로 채우고, `--set-secrets`는 기존 비밀 목록을 모두 바꾼다. 나중에 비밀 하나를 더할 때는 `--update-secrets`를 쓴다.
- `--allow-unauthenticated`: 앱이 로그인 전에 `/config`를 읽는다. 조직 정책(도메인 제한 공유)이 공개 접근을 막으면 거부될 수 있다 **[확인 필요: 교수님 조직의 정책]**. 그러면 소유자가 조직 관리자에게 묻고, 대안으로 호출자 IAM 검사를 끄는 공식 플래그 `--no-invoker-iam-check`를 `--allow-unauthenticated` 대신 쓸 수 있다(조직 정책이 이것도 막는지는 **[확인 필요]**).
- `--timeout 3600`이 거절되면 `3540`으로 낮춘다(`deploy.md` 8장의 [확인 필요]).
- 서버가 시작하지 못하면 배포가 "컨테이너가 시작되지 않았다"로 실패한다. 로그의 한국어 오류(예: `환경변수가 올바르지 않아요.` 다음 줄에 키 이름)를 보고 5장 파일이나 4장 비밀값을 고쳐 같은 명령을 다시 실행한다. 로그는 콘솔의 Cloud Run → 서비스 → 로그 탭에서 본다. 명령줄로는 `gcloud run services logs read "$SERVICE" --region "$REGION" --limit 50`을 쓸 수 있다 **[확인 필요: 이 명령이 GA인지]**.
- 메모리를 정하지 않았다(기본값). 로그에 메모리 부족이 보이면 `--memory 1Gi`를 더한다 **[확인 필요: Prisma와 NestJS가 기본 메모리에서 도는지는 실행해 보지 못했다]**.
- 시작 때 남는 경고(허용한 가짜 어댑터 이름 한 줄, `SENTRY_DSN` 없음)는 정상이다.
- 이 저장소에는 `main`의 CI가 성공하면 도는 `deploy.yml`이 있다. GitHub 환경과 변수를 채우기 전에는 그 실행이 첫 단계에서 실패한다. 이번 첫 배포와는 무관하고 Meta 제출 뒤에 환경을 채워 켠다.

## 8. 마이그레이션

- 개발 DB가 지금 최신(`20261211090000_user_suspension`까지)이라 **첫 배포에는 필요 없다.** 스테이징 서버는 개발 DB를 그대로 쓴다.
- 이후 새 마이그레이션이 생기면 개발 DB에 적용하기 전에 **소유자 확인을 먼저 받는다.** 개발 DB는 스테이징 서버와 같은 것이라, 적용하는 순간 스테이징에서 도는 옛 코드와 새 스키마가 같이 돈다. 옛 코드와 새 코드가 함께 돌아도 되는 모양인지 먼저 본다(`deploy.md` 5장).

## 9. 확인

```bash
export URL=$(gcloud run services describe "$SERVICE" --region "$REGION" --format='value(status.url)')
echo "$URL"
curl -s -o /dev/null -w '%{http_code}\n' "$URL/health"     # 200
curl -s "$URL/config"                                      # JSON. 약관 버전, 최소 앱 버전 등
curl -s -o /dev/null -w '%{http_code}\n' "$URL/docs"       # 404(운영 모드는 문서 경로가 없다)
```

- `--format='value(status.url)'`은 공식 문서의 예가 아니라 gcloud 일반 문법이다 **[확인 필요: 안 되면 `--format=yaml`로 `status.url`을 본다]**.
- 저장소 스크립트로 같은 확인을 한다(`api/scripts/smoke.ts`): `/health` 200, `/config` 200, `/docs` 404, `x-powered-by` 헤더 없음, `X-Request-Id` 헤더 있음. 이 스크립트는 `.env`를 읽지 않는다.

```bash
cd /Users/vincelee/Desktop/Cora-App/api
yarn smoke --base "$URL"
```

- `GET /me 200` 확인은 `SMOKE_SUPABASE_URL`, `SMOKE_SUPABASE_PUBLISHABLE_KEY`, `SMOKE_TEST_PHONE`(`+82100000XXXX`), `SMOKE_TEST_OTP`(6자리) 네 개를 모두 셸에 넣었을 때만 돈다(일부만 있으면 실패, 모두 없으면 "건너뜀"). 인증번호는 명령줄에 치지 않고(셸 기록에 남는다) 숨겨서 입력받는다: `read -rs SMOKE_TEST_OTP; export SMOKE_TEST_OTP`. 번호와 키도 같은 방법으로 넣고, 끝나면 `unset SMOKE_TEST_OTP SMOKE_TEST_PHONE SMOKE_SUPABASE_PUBLISHABLE_KEY SMOKE_SUPABASE_URL`. 10장의 테스트 번호를 만든 뒤 한 번 돌려 본다. 이 확인의 Supabase 호출 모양은 아직 실제 Supabase로 시험하지 못했다 **[확인 필요]**(`deploy.md` 10장 6번).
- Redis 연결이 안 되면 서버가 시작하지 못하고 로그에 `Redis에 연결하지 못했어요`가 남는다.
- 요청 IP: 보안 로그의 `ip`가 호스팅 프록시 주소가 아니라 요청한 기기의 공인 IP인지 한 번 본다. 프록시 주소로 보이면 `TRUST_PROXY_HOPS`를 고쳐 `gcloud run services update "$SERVICE" --region "$REGION" --update-env-vars TRUST_PROXY_HOPS=<값>`으로 다시 배포한다. Cloud Run이 `X-Forwarded-For`를 몇 개 붙이는지는 공식 문서로 확인하지 못했다 **[확인 필요]**(`deploy.md` 8장).

## 10. 로그인: Meta 검토자용 테스트 번호

검토자는 문자를 받을 수 없으므로, Supabase의 **테스트 번호와 고정 인증번호**로 로그인하게 한다(소유자 결정 12/12, 앱은 `AUTH_ADAPTER=real`). 순서는 **개발 Supabase에서 휴대폰 로그인을 켠다 → 테스트 번호를 등록한다 → 로그인을 확인한다 → 심사가 끝나면 지운다.** Supabase 콘솔 설정은 **소유자가 직접** 한다(원격 설정, 에이전트는 하지 않는다).

1. Authentication → Sign In / Providers → **Phone을 켠다.**
   - 개발 프로젝트는 지금 휴대폰 로그인이 꺼져 있고 이메일이 켜져 있다(`docs/launch/supabase-projects.md` 1장). 이메일은 그대로 둔다(개발 가짜 로그인과 시드 계정이 이메일 계정이다). 휴대폰만 더 켠다.
   - 휴대폰 제공자를 켤 때 SMS 업체(Twilio 등)를 꼭 골라야 하는지 확인하지 못했다. Supabase 문서는 "SMS 제공자도 설정하라"고만 한다 **[확인 필요]**. 업체 선택이 필수로 막으면 아래 4번의 훅을 먼저 등록해 본다.
2. 같은 Phone 설정의 **Test Phone Numbers and OTPs**에 `<번호>=<인증번호>`를 넣고(쉼표로 여러 개), 만료일(**Test OTPs Valid Until**)을 Meta 심사 기간보다 길게 잡는다. 문서는 만료일이 호스티드 프로젝트에서 필수라고 한다.
   - 번호는 `010-0000-XXXX` 대역만 쓴다. 시드 계정이 0001~0007을 쓰므로 겹치지 않게 `010-0000-9001` 같은 번호를 고른다. 입력란의 번호 모양(`+82...` 또는 `+` 없이 `82...`)은 대시보드 안내를 따르고, 한 번 로그인해 보고 확인한다 **[확인 필요]**.
   - 인증번호는 6자리 숫자다. 소유자가 정하고 이 문서에 적지 않는다.
   - **심사가 끝나면 테스트 번호를 지우거나 만료일을 당긴다**(Supabase 문서의 경고).
3. **테스트 번호는 문자 보내기 훅과 문자 업체를 거치지 않는다.** 근거는 Supabase Auth 소스(`internal/api/phone.go`, master)다: 테스트 번호이면 고정 인증번호를 쓰고 `if otp == ""` 가지(훅 호출 또는 업체 호출)를 건너뛴다. 이 소스는 호스티드 프로젝트가 아니라 공개 저장소 기준이다 **[확인 필요: 호스티드 프로젝트도 같은지는 스테이징에서 한 번 로그인해 보고 확인]**.
   - 그래서 `SMS_ADAPTER=fake`와 빈 `SEND_SMS_HOOK_SECRET`이 테스트 번호 로그인을 막지 않는다. 서버는 `SMS_ADAPTER=fake`일 때 `SEND_SMS_HOOK_SECRET`이 없어도 뜨고(`RequiredWhenReal`), 훅은 비밀값이 없으면 모든 요청을 거절한다(`docs/integrations/supabase-auth.md` 2장). 이 상태에서 **테스트 번호가 아닌 실제 번호는 인증번호를 받을 수 없다.**
   - `deploy.md` 2.3의 "SMS_ADAPTER=fake면 전화번호 로그인을 시험할 수 없다"는 실제 번호 기준이다. 테스트 번호는 해당하지 않는다.
4. (선택) 훅을 등록해야 한다면: Authentication → Hooks에서 HTTP 훅을 만들어 주소를 `$URL/auth-hooks/send-sms`로 하고, 대시보드가 주는 `v1,whsec_...` 값을 비밀값 `cora-staging-send-sms-hook-secret`으로 만든 뒤 서비스에 붙인다(`--update-secrets`는 다른 비밀을 지우지 않는다). 이 훅은 `SMS_ADAPTER=fake`라 문자를 보내지는 않는다.

```bash
create_secret cora-staging-send-sms-hook-secret
gcloud secrets add-iam-policy-binding cora-staging-send-sms-hook-secret \
  --member="serviceAccount:$RUNTIME_SA@$PROJECT.iam.gserviceaccount.com" \
  --role=roles/secretmanager.secretAccessor
gcloud run services update "$SERVICE" --region "$REGION" \
  --update-secrets SEND_SMS_HOOK_SECRET=cora-staging-send-sms-hook-secret:latest
```

5. 로그인 확인: 9장 `yarn smoke`에 `SMOKE_*` 넷을 넣어 돌리고, 11장 APK로도 한 번 로그인해 본다.
6. 이 번호로 로그인하면 **시드 데이터가 없는 새 사용자**가 생긴다. 시드 계정(010-0000-0001 등)은 이메일 계정이라 휴대폰 로그인과 이어지지 않는다. 검토자가 가게 데이터를 보게 하려면 역할을 고르고 직접 만들게 한다.
7. 개발 프로젝트의 휴대폰을 켜면 `CHECK_EXPECT=dev yarn check:auth-settings`가 실패한다(개발 기대값이 휴대폰 꺼짐). 돌릴 때 `CHECK_EXPECT_PHONE=true`를 함께 준다(`docs/integrations/supabase-auth.md` 13.3).
8. **심사가 끝나면 지운다**(소유자, 순서대로): (a) Test Phone Numbers and OTPs에서 번호를 지우거나 만료일을 지금으로 당긴다. (b) 휴대폰 로그인 제공자를 다시 끈다(개발 기대값으로 돌아간다). (c) 심사 번호로 만들어진 사용자(Authentication → Users)와 그 앱 데이터를 정리할지 정한다. (d) `CHECK_EXPECT=dev yarn check:auth-settings`가 `CHECK_EXPECT_PHONE` 없이 통과하는지 본다.

## 11. 앱 APK

서명은 `docs/launch/android-release.md`의 1~3장(키 만들기, `key.properties`)을 먼저 마친 상태여야 한다.

### 11.0 소유자 준비 항목 (앱 `CORA_ENV=prod`의 시작 조건)

앱은 `CORA_ENV=prod`로 빌드한다(소유자 결정 12/12). 이때 앱은 아래가 모두 맞아야 시작한다(`assertProductionConfig`). 빌드 전에 소유자가 각각 무엇으로 채울지 정해 둔다. **아직 정해지지 않은 것은 정해질 때까지 빌드하지 않는다**(`launch-checklist.md` 10번: `LEGAL_URL`과 문의 메일은 "대기: 도메인·문서 주소 소유자 준비").

| 시작 조건 | 채울 값 | 정할 사람 | 상태 |
|---|---|---|---|
| `API_BASE_URL`이 `https://` | 9장의 Cloud Run 기본 주소(`https://...run.app`). 첫 배포 뒤에 알 수 있다 | 자동(7·9장) | 배포 뒤 |
| `SUPABASE_URL`이 `https://` | 개발 프로젝트 주소(5장과 같은 값) | 정해져 있음 | 준비됨 |
| `SUPABASE_ANON_KEY`가 있음 | 개발 프로젝트의 공개 키 | 소유자(대시보드 또는 `app/config/dev.json`) | 소유자 준비 |
| `LEGAL_URL`이 `https://` | 이용약관·처리방침을 한 페이지에 두고 `#terms`, `#privacy`로 가리키는 웹 문서의 주소. 어디에 올릴지(도메인, 호스팅)를 소유자가 정한다 | 소유자 | **미정** |
| `OPERATOR_EMAIL`이 비지 않음 | 문의하기가 쓸 운영자 메일 주소. 서버 5장 `OPERATOR_EMAIL`과 같게 해도 된다 | 소유자 | **미정** |

### 11.1 설정 파일

```bash
cp app/config/staging.example.json app/config/staging.json
```

`app/config/staging.json`을 열어 값을 채운다. 이 파일은 `.gitignore`(`app/config/*.json`)에 걸려 커밋되지 않는다. 키 이름은 `dev.example.json`과 같고 값만 다르다.

| 키 | 값 |
|---|---|
| `CORA_ENV` | `prod` (아래 근거) |
| `AUTH_ADAPTER` | `real` |
| `SUPABASE_URL` | 개발 프로젝트 주소(`https://...supabase.co`). 5장 `SUPABASE_URL`과 같다 |
| `SUPABASE_ANON_KEY` | 개발 프로젝트의 공개 키(publishable/anon). 서비스 역할 키가 아니다. 개발 `app/config/dev.json`과 같은 값 |
| `API_BASE_URL` | 9장 `$URL`(`https://...run.app`) |
| `OPERATOR_EMAIL` | 문의 메일 주소 |
| `LEGAL_URL` | 약관·처리방침 웹 문서 주소(`https://`, `#terms`·`#privacy` 앞부분) |
| `SENTRY_DSN` | 비워 둔다 |

### 11.2 `CORA_ENV`와 `AUTH_ADAPTER` 값의 근거 (`app/lib/core/config/app_config.dart`)

- `CORA_ENV`는 `dev` 또는 `prod`만 받는다. 비어 있거나 다른 값이면 앱이 시작하지 못한다.
- `AUTH_ADAPTER`는 `fake` 또는 `real`이다. 개발(`dev`)에서만 비워 두면 `fake`가 되고, 운영(`prod`)에서 비어 있으면 던진다. **운영(`prod`) 빌드에서 `fake`는 시작을 거부한다**(`assertAuthAdapterStartable`). `real`은 Supabase 휴대폰 인증번호 로그인이다.
- `CORA_ENV=prod`일 때 시작 전에 검사한다(`assertProductionConfig`): `SUPABASE_URL`과 `API_BASE_URL`이 `https://`, `SUPABASE_ANON_KEY` 있음, `LEGAL_URL`이 `https://`, `OPERATOR_EMAIL` 있음. **하나라도 어긋나면 앱이 시작하지 않는다.** 그래서 스테이징 서버가 `https`(Cloud Run 기본 주소)이어야 하고, 약관 주소와 문의 메일을 미리 정해 두어야 한다.
- `CORA_ENV=prod`는 컴파일 시점에 가짜 로그인, 모션 갤러리, 가짜 결제창, 가짜 인스타그램 연결 화면을 앱에서 뺀다(`kDevScreensCompiledIn`). Meta에 내는 APK에 개발용 화면이 없어야 해서 **`prod`를 권한다.** `prod`에서도 서버는 스테이징이므로 이름이 헷갈릴 수 있다. 앱의 `prod`는 "출시용 빌드 규칙"이고, 서버의 `DEPLOY_ENV=staging`과는 별개다.
- 결정: **`CORA_ENV=prod` + `AUTH_ADAPTER=real`**(소유자 12/12). 11.0의 조건이 모두 채워져야 한다. 가짜 결제창이 없고 서버도 `/dev/fake-payments/*`를 닫아 두어서(운영 모드) **앱에서 결제를 끝낼 수 없다.** 참고로 `dev`를 고르면 개발용 화면과 가짜 로그인이 앱에 남아 Meta 제출용으로 맞지 않는다.
- 인스타그램 연결: `prod` 앱은 가짜 연결 화면이 아니라 서버를 부른다(`instagram_connect_page.dart`의 `vm.begin()`). 서버가 지금은 가짜 어댑터라 실제 연결이 되지 않는다. 심사에서 실제로 동작하게 하려면 **별도 작업으로 실제 어댑터를 만든 뒤 5장 끝의 자리에 따라 `SNS_CONNECT_ADAPTER`·`INSTAGRAM_ADAPTER` 등을 `real`로 바꾼다.** 그때까지 가짜 어댑터가 `prod` 앱에 어떤 응답을 주는지는 확인하지 못했다 **[확인 필요]**.

### 11.3 빌드와 서명 확인

```bash
cd /Users/vincelee/Desktop/Cora-App/app     # 이 명령은 app/에서 실행한다
CORA_REQUIRE_RELEASE_KEY=true flutter build apk --release --dart-define-from-file=config/staging.json
cd ..                                        # 아래 서명 확인은 저장소 루트에서 실행한다
```

결과물은 `app/build/app/outputs/flutter-apk/app-release.apk`다. `key.properties`가 없으면 엄격 모드가 빌드를 멈춘다(`docs/launch/android-release.md` 5장). 이 빌드는 아직 한 번도 실행해 보지 않았다 **[확인 필요]**.

서명 확인(필수). `CN=Android Debug`가 보이면 debug 키로 서명된 것이니 내지 않는다.

```bash
$ANDROID_HOME/build-tools/<버전>/apksigner verify --print-certs app/build/app/outputs/flutter-apk/app-release.apk
```

(위 `cd ..`로 저장소 루트에 있어야 경로가 맞는다. 업로드 키의 인증서가 보여야 한다.)

선택 확인: 운영 규칙으로 컴파일됐는지 `scripts/check-release-binary.sh`가 가짜 구현 이름을 찾는다. 이 스크립트는 난독화하지 않은 빌드에서만 의미가 있고 APK 안의 `libapp.so`에 쓸 수 있는지는 확인하지 못했다 **[확인 필요]**.

설치해 확인: 로그인 화면에서 10장의 테스트 번호와 인증번호로 들어가지는지, 서버 로그에 요청이 오는지 본다.

## 12. 되돌리기와 정리

- **서비스를 이전 판으로 되돌리기**: `gcloud run revisions list --service "$SERVICE" --region "$REGION"`으로 판을 보고 `gcloud run services update-traffic "$SERVICE" --region "$REGION" --to-revisions <판 이름>=100`(`deploy.md` 5장).
- **잠시 멈추기(비용 줄이기)**: 이 서비스는 최소 인스턴스 1과 CPU 항상 할당이라 **요청이 없어도 계속 요금이 나간다**(작업 큐 작업자와 WebSocket이 켜져 있어야 해서). 사용하지 않을 때 `gcloud run services update "$SERVICE" --region "$REGION" --min-instances 0 --cpu-throttling`로 낮출 수 있다 **[확인 필요: 플래그 문서를 읽지 않았다]**. 다시 쓰기 전에 `--min-instances 1 --no-cpu-throttling`으로 되돌린다. 월 요금 규모는 확인하지 못했다 **[확인 필요]**.
- **서비스 삭제**: `gcloud run services delete "$SERVICE" --region "$REGION"`. 서비스와 판이 사라지고 되돌릴 수 없다. 이미지, 비밀값, Upstash는 남는다.
- **정리할 것**(안 쓰게 되면 소유자가 직접, 하나씩):
  1. Cloud Run 서비스(위).
  2. Artifact Registry 이미지·저장소: 저장 용량으로 요금이 난다. `gcloud artifacts repositories delete "$REPO" --location "$REGION"` **[확인 필요]**.
  3. Secret Manager 비밀값 여섯 개(+ 선택 하나): `gcloud secrets delete <이름>` **[확인 필요]**. 서비스 역할 키와 DB 주소의 복사본이므로 안 쓰면 지운다.
  4. Cloud Build가 올린 소스 임시 버킷(`gs://<프로젝트>_cloudbuild`)의 소스 압축 파일 **[확인 필요]**.
  5. Upstash 데이터베이스(콘솔에서 삭제). 큐 데이터가 사라진다.
  6. Supabase 개발 프로젝트의 테스트 번호와 휴대폰 로그인 제공자(10장).
- 비용 주의: Cloud Run 상시 인스턴스, Artifact Registry 저장 용량, Secret Manager 버전과 접근 횟수, Upstash(3장)가 모두 교수님 계정의 결제로 나간다. 예상 금액은 이 문서에서 계산하지 못했다.

## 출처 (확인일 2026-12-12)

- `gcloud builds submit`(`--tag`, `--region`, `--ignore-file`, `--timeout`, `.gcloudignore` 동작): https://docs.cloud.google.com/sdk/gcloud/reference/builds/submit
- Cloud Build 지역 목록(`asia-northeast3` 포함): https://docs.cloud.google.com/build/docs/locations
- Cloud Build 이미지 빌드와 Artifact Registry push: https://docs.cloud.google.com/build/docs/build-push-docker-image
- Cloud Build 기본 서비스 계정(Compute Engine 기본 계정): https://docs.cloud.google.com/build/docs/cloud-build-service-account-updates
- `gcloud run deploy` 플래그: https://docs.cloud.google.com/sdk/gcloud/reference/run/deploy
- Cloud Run 비밀값(`--set-secrets`, `--update-secrets`, `secretmanager.secretAccessor`): https://docs.cloud.google.com/run/docs/configuring/services/secrets
- `gcloud secrets create`: https://docs.cloud.google.com/sdk/gcloud/reference/secrets/create , `versions add`: https://docs.cloud.google.com/sdk/gcloud/reference/secrets/versions/add , `add-iam-policy-binding`: https://docs.cloud.google.com/sdk/gcloud/reference/secrets/add-iam-policy-binding
- `gcloud artifacts repositories create`: https://docs.cloud.google.com/sdk/gcloud/reference/artifacts/repositories/create
- `gcloud services enable`: https://docs.cloud.google.com/sdk/gcloud/reference/services/enable
- `gcloud run services delete`/`describe`: https://docs.cloud.google.com/sdk/gcloud/reference/run/services/delete , https://docs.cloud.google.com/sdk/gcloud/reference/run/services/describe
- Upstash 가격(무료 등급·사용량·고정 요금제): https://upstash.com/pricing/redis
- Upstash eviction(기본 꺼짐, 가득 차면 쓰기 거부): https://upstash.com/docs/redis/features/eviction
- Upstash 접속 주소·TLS(`rediss://`, 끌 수 없음): https://upstash.com/docs/redis/howto/connectclient
- Upstash와 BullMQ(고정 요금제 권장, 일이 없어도 명령이 나감): https://upstash.com/docs/redis/integrations/bullmq
- BullMQ 휴지 중 5초 명령(`drainDelay` 기본값): Upstash 문서와 BullMQ 토론(검색 결과, 원문을 직접 읽지는 못함) https://github.com/taskforcesh/bullmq/discussions/2976
- Supabase 테스트 번호가 훅·업체 호출을 건너뜀: https://github.com/supabase/auth/blob/master/internal/api/phone.go
- Supabase 테스트 번호 설정(만료일, 한도): `docs/integrations/supabase-auth.md` 3장이 인용한 https://supabase.com/docs/guides/auth/testing-auth-flows (이번에 이 주소가 열리지 않아 다시 읽지 못했다)
