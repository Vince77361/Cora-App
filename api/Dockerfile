# Cora 서버 이미지. 설명과 배포 절차: docs/launch/deploy.md
# 이미지는 CI에서만 만든다(로컬 디스크를 아끼려는 소유자 결정). 맥에서 직접 빌드하지 않는다.
#
# 기준 이미지는 Node 26(저장소 루트 .nvmrc와 package.json engines와 같은 메이저) slim을 digest로 고정한다.
# 태그는 다른 이미지로 옮겨질 수 있어서 digest로 못 박는다. 올릴 때는 docs/launch/deploy.md 7장 절차로 digest를 다시 확인한다.
# 확인: Docker Hub 레지스트리 API의 library/node:26-slim (2026-12-06, 다중 플랫폼 index digest).

# ---- 빌드 단계: 개발 의존성까지 설치하고 TypeScript를 빌드한다 ----
FROM node:26-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389 AS build
WORKDIR /app

# Prisma 엔진이 시스템 OpenSSL을 찾는다(slim에는 없다). ca-certificates는 엔진 내려받기(HTTPS)에 쓴다.
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Node 26 기준 이미지에는 yarn이 없다(nodejs/docker-node 26 Dockerfile에 yarn 설치가 없다). 잠금 파일(yarn.lock v1)을 만든 버전과 같은 1.22.22를 고정한다.
RUN npm install --global yarn@1.22.22

# 의존성 층을 먼저 만들어 소스만 바뀌면 설치를 다시 하지 않게 한다.
# postinstall(prisma generate)이 prisma/schema.prisma를 읽으므로 prisma 폴더를 함께 둔다.
COPY package.json yarn.lock ./
COPY prisma ./prisma
RUN yarn install --frozen-lockfile

COPY . .
RUN yarn build

# 개발 의존성을 지워 운영 의존성만 남긴다. 제자리에서 지우므로 이미 받은 Prisma 엔진(조회 엔진, 마이그레이션 엔진)은 그대로 남는다.
# --ignore-scripts는 postinstall이 새 엔진을 내려받게 하지 않으려는 것이고, 클라이언트는 바로 아래에서 다시 만든다.
RUN yarn install --frozen-lockfile --production --ignore-scripts \
    && node_modules/.bin/prisma generate

# ---- 실행 단계: 운영 의존성 + dist + prisma + 관리자 웹만 ----
FROM node:26-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389 AS runtime
WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production

# 기준 이미지가 만들어 둔 비루트 사용자 node(uid 1000)로 돈다. 파일은 읽기만 하므로 소유자만 맞춘다.
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
# 마이그레이션 일회성 작업(prisma migrate deploy)이 같은 이미지에서 prisma/를 읽는다.
COPY --from=build --chown=node:node /app/prisma ./prisma
# 관리자 웹 정적 파일. 서버가 dist의 한 단계 위(/app/admin-web)에서 찾는다(app.setup.ts의 ADMIN_WEB_DIR).
COPY --from=build --chown=node:node /app/admin-web ./admin-web
COPY --from=build --chown=node:node /app/package.json ./package.json

USER node

# 포트는 호스팅이 PORT 환경변수로 넘긴다(main.ts가 읽는다). 종료 신호는 node가 직접 받아야 하므로 셸을 거치지 않는 배열 형식이다.
CMD ["node", "dist/main.js"]
