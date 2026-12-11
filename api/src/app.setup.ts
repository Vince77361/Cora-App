import { join, posix } from 'node:path';
import {
  INestApplication,
  NotFoundException,
  UnsupportedMediaTypeException,
  ValidationError,
  ValidationPipe,
} from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule } from '@nestjs/swagger';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { isAllowed, parseAllowedIps } from './admin/admin/admin-ip';
import { AppError } from './core/common/errors/app-error';
import { AllExceptionsFilter } from './core/common/errors/all-exceptions.filter';
import { securityLog } from './core/common/logging/security-log';
import { ErrorReporterHolder } from './core/common/observability/error-reporter-holder';
import {
  NoopErrorReporter,
  type ErrorReporter,
} from './core/common/observability/error-reporter';
import { requestIdMiddleware } from './core/common/request-context/request-id.middleware';
import { Env } from './core/config/env';
import { buildOpenApiDocument } from './openapi';

// JSON 본문의 최대 크기. 이 API의 요청은 작은 JSON뿐이고 사진은 서명된 주소로 Storage에 바로 올린다.
export const JSON_BODY_LIMIT = '100kb';
// JSON이 아닌 원문 본문을 받는 경로(서명이 받은 본문 그대로에 대한 것이라서). 새로 열 때 여기에 적는다.
// 정확히 일치하는 경로만 건너뛴다. Supabase Send SMS Hook 경로도 서명을 먼저 보고 거절하도록 여기 둔다.
const RAW_BODY_PATHS = ['/webhooks/payments', '/auth-hooks/send-sms'];
export const UNSUPPORTED_MEDIA_TYPE_MESSAGE =
  '요청은 JSON(application/json)으로 보내 주세요.';

// 관리자 웹 정적 파일(설계 R1·R17). TypeScript 빌드 대상 밖이라 src(ts-node·jest)와 dist(빌드) 어느 쪽에서 불러도
// 이 파일의 한 단계 위(api/)에 있는 admin-web을 가리킨다(src/app.setup.ts와 dist/app.setup.js가 같은 깊이다).
export const ADMIN_WEB_DIR = join(__dirname, '..', 'admin-web');

// 관리자 웹 정적 파일을 /admin에 붙인다. ADMIN_WEB_ENABLED=on일 때만 부른다(꺼져 있으면 /admin 아래가 모두 없는 경로의 404다).
// express를 직접 import하지 않고 NestExpressApplication.useStaticAssets를 쓴다(express는 직접 의존성이 아니다).
// fallthrough는 기본값(true) 그대로다: 파일이 없는 /admin/api/*는 404로 끝나지 않고 뒤의 Nest 라우터(관리자 가드)로 넘어간다.
// /admin 아래 경로(마운트 기준, 예: '/api/me')가 관리자 API인가.
// 정적 서빙(send)은 경로를 디코드하고 점 구간(..)을 접은 뒤 파일을 찾는다. 그래서 날것의 경로만 보면
// '/api/%2e%2e/login.html'이 API처럼 보여 IP 검사를 건너뛰고도 login.html로 나간다.
// 디코드한 경로가 이미 정규화된 모양일 때만 API로 본다. 디코드가 실패하거나 점 구간이 있으면 화면 파일로 보고 IP를 검사한다.
function isAdminApiPath(rawPath: string): boolean {
  let path: string;
  try {
    path = decodeURIComponent(rawPath);
  } catch {
    return false;
  }
  if (posix.normalize(path) !== path) return false;
  if (path.split('/').some((segment) => segment === '.' || segment === '..')) {
    return false;
  }
  return path === '/api' || path.startsWith('/api/');
}

// 화면 옆에 있는 Node 시험 파일(*.test.mjs)인가. 화면이 쓰지 않으므로 내보내지 않는다(최종 검토 M5, 비밀은 없지만 내보낼 까닭도 없다).
// 정적 서빙이 디코드한 뒤 파일을 찾고 개발 기기(macOS)의 파일 이름은 대소문자를 가리지 않으므로, 디코드·소문자로 바꿔 본다.
// 디코드가 실패하는 경로는 정적 서빙도 파일로 내주지 않는다(400).
function isAdminTestFilePath(rawPath: string): boolean {
  try {
    return decodeURIComponent(rawPath).toLowerCase().endsWith('.test.mjs');
  } catch {
    return false;
  }
}

function serveAdminWeb(app: INestApplication, env: Env): void {
  const allowed = parseAllowedIps(env.ADMIN_WEB_ALLOWED_IPS, {
    production: env.NODE_ENV === 'production',
  });
  // 허용 목록 밖에서는 화면 파일도 없는 경로와 같은 404로 답한다(설계 3.6: 관리자 웹이 있다는 것도 드러내지 않는다).
  // /admin/api/*는 AdminIpGuard가 같은 일을 하므로 여기서 보지 않는다(보안 로그가 두 번 남지 않게).
  app.use('/admin', (req: Request, _res: Response, next: NextFunction) => {
    if (isAdminApiPath(req.path)) return next();
    if (isAllowed(allowed, req.ip ?? '')) return next();
    securityLog('ADMIN_DENIED', { result: 'DENIED', reason: 'IP' });
    next(new NotFoundException(`Cannot ${req.method} ${req.originalUrl}`));
  });
  // 허용 IP에도 시험 파일은 없는 경로와 같은 404로 답한다(정적 서빙보다 먼저 거른다).
  app.use('/admin', (req: Request, _res: Response, next: NextFunction) => {
    if (!isAdminTestFilePath(req.path)) return next();
    next(new NotFoundException(`Cannot ${req.method} ${req.originalUrl}`));
  });
  (app as NestExpressApplication).useStaticAssets(ADMIN_WEB_DIR, {
    prefix: '/admin',
    index: 'index.html',
    // 설계 문서의 /admin/setup처럼 확장자 없는 주소도 연다.
    extensions: ['html'],
    setHeaders: (res: Response, path: string) => {
      // 로그인·설정 화면이 오래된 사본으로 남지 않게 HTML은 저장하지 않는다.
      // 스크립트·스타일은 저장하되 쓸 때마다 다시 확인한다(배포 뒤 옛 파일과 새 API가 섞이지 않게).
      res.setHeader(
        'Cache-Control',
        path.endsWith('.html') ? 'no-store' : 'no-cache',
      );
      // 검색 엔진에 관리자 화면이 잡히지 않게 한다(리퍼러는 helmet 기본값 no-referrer가 이미 막는다).
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    },
  });
}

// 본문이 있는 요청은 JSON이어야 한다. body-parser는 다른 형식을 조용히 건너뛰어 서비스가 빈 본문을 보게 되므로 미리 415로 돌려준다.
// 길이가 0인 본문은 본문이 아니다(Content-Length: 0을 보내는 클라이언트가 많다). Express의 hasBody는 이것도 본문으로 쳐서 직접 판단한다.
function hasBody(req: Request): boolean {
  return (
    req.headers['transfer-encoding'] !== undefined ||
    Number(req.headers['content-length'] ?? 0) > 0
  );
}

function requireJsonBody(req: Request, _res: Response, next: NextFunction) {
  if (
    !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
    !RAW_BODY_PATHS.includes(req.path) &&
    hasBody(req) &&
    !req.is('application/json')
  ) {
    next(new UnsupportedMediaTypeException(UNSUPPORTED_MEDIA_TYPE_MESSAGE));
    return;
  }
  next();
}

// 중첩 DTO까지 풀어서 필드별 메시지 배열로 만든다.
function flatten(
  errors: ValidationError[],
  parent = '',
): { field: string; messages: string[] }[] {
  return errors.flatMap((e) => {
    const field = parent ? `${parent}.${e.property}` : e.property;
    const own = e.constraints
      ? [{ field, messages: Object.values(e.constraints) }]
      : [];
    return [...own, ...flatten(e.children ?? [], field)];
  });
}

// main.ts와 모든 e2e 테스트가 같은 설정을 쓰도록 한 곳에 모은다.
export function setupApp(
  app: INestApplication,
  opts: { env: Env; errorReporter?: ErrorReporter },
): void {
  const { env } = opts;
  const isProduction = env.NODE_ENV === 'production';
  const server = app.getHttpAdapter().getInstance() as {
    set(key: string, value: unknown): void;
    disable(key: string): void;
  };
  // 값이 0이면 X-Forwarded-For를 믿지 않는다. 프록시 수만큼만 믿어야 요청 IP를 속일 수 없다.
  server.set('trust proxy', env.TRUST_PROXY_HOPS);
  server.disable('x-powered-by');

  // 가장 먼저 등록한다: 본문 해석이나 가드가 실패해도 오류 응답과 로그가 같은 요청 ID를 쓰게.
  app.use(requestIdMiddleware);

  // 보안 헤더는 helmet 기본값이다. Swagger UI(개발에서만 열린다)는 인라인 스크립트가 필요해 /docs 경로에만 CSP를 끈다.
  const secure = helmet();
  const secureWithoutCsp = helmet({ contentSecurityPolicy: false });
  app.use((req: Request, res: Response, next: NextFunction) => {
    const isDocs =
      !isProduction &&
      (req.path === '/docs-json' || /^\/docs(\/|$)/.test(req.path));
    (isDocs ? secureWithoutCsp : secure)(req, res, next);
  });

  app.use(requireJsonBody);
  // Nest가 기본으로 등록하는 파서 대신 한도를 정해 둔다. rawBody 보관은 앱 옵션(rawBody: true)을 그대로 따른다.
  (app as NestExpressApplication).useBodyParser('json', {
    limit: JSON_BODY_LIMIT,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (errors) =>
        new AppError(
          'VALIDATION_FAILED',
          '요청 값이 올바르지 않아요.',
          flatten(errors),
        ),
    }),
  );
  // 오류 보고기는 main.ts가 SDK를 일찍 시작하려고 미리 만들어 넘긴다. 주지 않으면(시험) 아무것도 안 하는 구현이다:
  // SDK는 main.ts에서만 시작해, 시험 앱이 .env의 DSN으로 진짜 SDK를 켜지 않게 한다.
  app.useGlobalFilters(
    new AllExceptionsFilter(opts.errorReporter ?? new NoopErrorReporter()),
  );
  // 요청 밖에서 난 오류(백그라운드 푸시 실패 등)도 같은 보고기로 간다.
  if (opts.errorReporter) {
    app.get(ErrorReporterHolder, { strict: false }).use(opts.errorReporter);
  }

  // helmet 뒤에 붙여 관리자 화면도 기본 CSP(인라인 스크립트 금지)를 그대로 받는다.
  if (env.ADMIN_WEB_ENABLED === 'on') serveAdminWeb(app, env);

  // 운영에서는 API 구조를 밖에 보이지 않게 문서 경로 자체를 만들지 않는다. 문서 파일은 yarn openapi:export가 따로 만든다.
  if (!isProduction) {
    SwaggerModule.setup('docs', app, buildOpenApiDocument(app));
  }
}
