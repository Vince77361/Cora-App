#!/bin/sh
# 서버 이미지 "안에서" 도는 검사. scripts/check-image.sh가 컨테이너에 표준 입력으로 넣어 실행한다.
# 비밀값·개발용 파일이 이미지에 없고, 비루트로 뜨며, 실행에 필요한 것이 있는지 본다.
# 하나라도 어긋나면 이유를 출력하고 종료 코드 1이다. 파일 내용은 출력하지 않는다(이름만).
# 시험: APP_DIR=<가짜 폴더>로 돌리면 /app 대신 그 폴더를 본다.
app="${APP_DIR:-/app}"
fail=0

bad() {
  echo "실패: $1"
  fail=1
}

# 1) 비루트. root(uid 0)로 뜨면 컨테이너 탈출 한 번에 호스트 권한이 된다.
uid="$(id -u)"
[ "$uid" != "0" ] || bad "이미지가 root(uid 0)로 실행돼요."

# 2) 있으면 안 되는 것: .env 계열(node_modules 안의 패키지 파일은 제외), 시드, 시험, 소스, 운영 보조 스크립트.
leaked="$(find "$app" -path "$app/node_modules" -prune -o -name '.env*' -print 2>/dev/null)"
[ -z "$leaked" ] || bad ".env 파일이 이미지에 있어요: $leaked"
for forbidden in seed test scripts src; do
  [ ! -e "$app/$forbidden" ] || bad "$app/$forbidden 이(가) 이미지에 있어요."
done
# 관리자 웹 옆의 Node 시험 파일도 내보내지 않는다.
tests="$(find "$app/admin-web" -name '*.test.mjs' -print 2>/dev/null)"
[ -z "$tests" ] || bad "관리자 웹 시험 파일이 이미지에 있어요: $tests"

# 3) 개발 의존성이 없다(운영 의존성만). jest는 개발 의존성에만 있다.
[ ! -e "$app/node_modules/.bin/jest" ] || bad "개발 의존성(jest)이 이미지에 있어요."

# 4) 있어야 하는 것: 서버·운영 명령 진입점, 마이그레이션, 관리자 웹.
for required in dist/main.js dist/ops-main.js prisma/schema.prisma prisma/migrations admin-web/index.html node_modules/.bin/prisma; do
  [ -e "$app/$required" ] || bad "$app/$required 이(가) 이미지에 없어요."
done

# 5) 네트워크 없이 Prisma가 동작한다: 클라이언트가 만들어져 있고(Prisma.ModelName이 있다), 마이그레이션 엔진이 이미지 안에 있다.
#    (docker run --network none으로 부르므로, 엔진이 없어 내려받아야 하면 여기서 실패한다.)
if [ -z "${APP_DIR:-}" ]; then
  (cd "$app" && node -e "const { Prisma } = require('@prisma/client'); if (!Prisma.ModelName) process.exit(1)") \
    || bad "Prisma 클라이언트가 만들어져 있지 않아요."
  (cd "$app" && node_modules/.bin/prisma --version >/dev/null 2>&1) \
    || bad "prisma --version이 네트워크 없이 실행되지 않아요(엔진이 이미지에 없을 수 있어요)."
fi

if [ "$fail" -ne 0 ]; then
  exit 1
fi
echo "이미지 내용 확인 통과: 비루트(uid $uid), .env·seed·test·scripts·src 없음, 운영 의존성만, 필수 파일 있음."
