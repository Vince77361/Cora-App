import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SeedError } from './supabase-admin';

export const DEPLOY_ENVS = ['staging', 'production'] as const;
export type DeployEnv = (typeof DEPLOY_ENVS)[number];

export type DeployProjects = Record<DeployEnv, { projectRef: string }>;

const last4 = (value: string) => value.slice(-4);

// SUPABASE_URL이 정확히 `https://<ref>.supabase.co`(끝 점·끝 슬래시·대소문자 차이만 허용)일 때 그 ref를 돌려준다.
// 다른 모양이면 null. 서비스 역할 키가 이 주소로 그대로 실려 나가므로, 개발 진입점의 projectRefOf처럼
// 호스트의 첫 라벨만 보지 않고 호스트 전체·스킴·포트·userinfo·경로를 모두 고정한다.
// 호스트는 URL 파서가 소문자로 정규화해 준다.
function strictSupabaseRef(supabaseUrl: string | undefined): string | null {
  if (!supabaseUrl) return null;
  let url: URL;
  try {
    url = new URL(supabaseUrl);
  } catch {
    return null;
  }
  if (
    url.protocol !== 'https:' ||
    url.port !== '' ||
    url.username !== '' ||
    url.password !== '' ||
    url.pathname !== '/' ||
    url.search !== '' ||
    url.hash !== ''
  ) {
    return null;
  }
  // 정규화된 호스트 끝의 점 하나는 같은 호스트라 떼고 본다.
  const host = url.hostname.replace(/\.$/, '');
  const match = /^([a-z0-9-]+)\.supabase\.co$/.exec(host);
  return match ? match[1] : null;
}

// 스테이징·운영 프로젝트의 ref. 개발 프로젝트처럼 공개 값이라 커밋된 파일(seed/deploy-projects.json)에 둔다.
// 소유자가 프로젝트를 만들면 그 파일에 ref를 적는다. 비어 있으면 아직 그 프로젝트가 없다는 뜻이라 쓸 수 없다.
export function readDeployProjectRef(): DeployProjects {
  const raw = readFileSync(join(__dirname, '../deploy-projects.json'), 'utf8');
  const parsed = JSON.parse(raw) as Partial<
    Record<DeployEnv, { projectRef?: unknown }>
  >;
  const result = {} as DeployProjects;
  for (const env of DEPLOY_ENVS) {
    const ref = parsed[env]?.projectRef;
    if (typeof ref !== 'string') {
      throw new SeedError(
        `seed/deploy-projects.json에 ${env}.projectRef가 없어요.`,
      );
    }
    result[env] = { projectRef: ref };
  }
  return result;
}

// `--env <값> --project-ref <값>`(또는 `--env=<값>`)만 받는다. 모르는 인자는 오타일 수 있어 거부한다.
export function parseDeployArgs(argv: string[]): {
  env: string | undefined;
  projectRef: string | undefined;
} {
  const out: { env?: string; projectRef?: string } = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const eq = arg.indexOf('=');
    const name = eq === -1 ? arg : arg.slice(0, eq);
    if (name !== '--env' && name !== '--project-ref') {
      throw new SeedError(
        '알 수 없는 인자예요. 쓰는 법: --env <staging|production> --project-ref <ref>',
      );
    }
    const value = eq === -1 ? argv[(i += 1)] : arg.slice(eq + 1);
    if (name === '--env') out.env = value;
    else out.projectRef = value;
  }
  return { env: out.env, projectRef: out.projectRef };
}

// 스테이징·운영 프로젝트에 쓰기 전에 대상을 확인한다. 환경 이름, 사람이 직접 친 ref, 커밋된 파일의 ref,
// 셸의 SUPABASE_URL이 모두 같은 프로젝트를 가리킬 때만 통과하고, 통과하면 환경 이름을 돌려준다.
// 개발 프로젝트는 어떤 경우에도 거부한다. 거부 메시지에는 ref의 끝 4자리까지만 담는다.
export function assertDeployTarget(target: {
  deployEnv: string | undefined;
  projectRefArg: string | undefined;
  supabaseUrl: string | undefined;
  deployProjects: DeployProjects;
  devProjectRef: string;
}): DeployEnv {
  const env = DEPLOY_ENVS.find((e) => e === target.deployEnv);
  if (env === undefined) {
    // 입력값은 되풀이하지 않는다. 실수로 ref나 키를 --env에 넣어도 화면에 남지 않게 하려고.
    throw new SeedError('--env는 staging 또는 production 중 하나여야 해요.');
  }
  if (!target.projectRefArg) {
    throw new SeedError(
      '--project-ref가 필요해요. 만들려는 프로젝트의 ref를 직접 적어 주세요.',
    );
  }
  const { staging, production } = target.deployProjects;
  // 파일의 두 환경이 같은 ref면 어느 이름으로 불러도 같은 프로젝트에 쓰고, 스테이징 이름으로 운영에
  // 쓰면 운영 재입력 확인도 건너뛰게 된다. 복사 실수를 여기서 막는다.
  if (
    staging.projectRef !== '' &&
    staging.projectRef === production.projectRef
  ) {
    throw new SeedError(
      `seed/deploy-projects.json의 staging과 production이 같은 프로젝트(…${last4(staging.projectRef)})라서 중단해요. 두 환경은 서로 다른 프로젝트여야 해요.`,
    );
  }
  // 선택한 환경이 아니어도 파일에 개발 프로젝트가 적혀 있으면 파일이 잘못된 것이라 멈춘다.
  if (
    staging.projectRef === target.devProjectRef ||
    production.projectRef === target.devProjectRef
  ) {
    throw new SeedError(
      `seed/deploy-projects.json이 개발 프로젝트(…${last4(target.devProjectRef)})를 가리켜서 중단해요. 개발 프로젝트는 yarn setup:supabase로 설정해요.`,
    );
  }
  const fileRef = target.deployProjects[env].projectRef;
  if (fileRef === '') {
    throw new SeedError(
      `소유자가 프로젝트를 만든 뒤 ref를 seed/deploy-projects.json의 ${env}.projectRef에 적어야 해요.`,
    );
  }
  if (
    fileRef === target.devProjectRef ||
    target.projectRefArg === target.devProjectRef
  ) {
    throw new SeedError(
      `${env} 대상이 개발 프로젝트(…${last4(target.devProjectRef)})라서 중단해요. 개발 프로젝트는 yarn setup:supabase로 설정해요.`,
    );
  }
  if (target.projectRefArg !== fileRef) {
    throw new SeedError(
      `--project-ref(…${last4(target.projectRefArg)})가 seed/deploy-projects.json의 ${env} 프로젝트(…${last4(fileRef)})와 달라서 중단해요.`,
    );
  }
  const urlRef = strictSupabaseRef(target.supabaseUrl);
  if (urlRef === null) {
    // 주소 값은 되풀이하지 않는다(userinfo에 비밀이 있을 수 있다).
    throw new SeedError(
      'SUPABASE_URL이 https://<ref>.supabase.co 형식이 아니라서 중단해요. 포트·계정 정보·경로 없이 그 형식 그대로 셸에 넣어 주세요.',
    );
  }
  if (urlRef !== fileRef) {
    throw new SeedError(
      `SUPABASE_URL의 프로젝트(…${last4(urlRef)})가 ${env} 프로젝트(…${last4(fileRef)})가 아니라서 중단해요.`,
    );
  }
  return env;
}

// 운영에 쓰기 직전 마지막 확인. 사람이 프로젝트 ref의 끝 4자리를 직접 다시 치게 한다.
// 질문에 답을 적지 않는 이유: 화면에서 베껴 치는 확인은 확인이 아니라 습관이 되기 때문이다.
// TTY가 아니면(파이프, CI, 자동 실행) 사람이 보고 있다고 믿을 수 없어 거부한다.
export async function confirmProduction(input: {
  ref: string;
  isTTY: boolean;
  ask: (prompt: string) => Promise<string>;
}): Promise<void> {
  if (!input.isTTY) {
    throw new SeedError(
      '운영에는 터미널에서 직접 실행할 때만 쓸 수 있어요. (입력이 터미널이 아니라서 중단해요)',
    );
  }
  const answer = await input.ask(
    '운영 프로젝트에 Storage 버킷을 만들어요. 계속하려면 프로젝트 ref의 끝 4자리를 입력하세요: ',
  );
  if (answer.trim() !== last4(input.ref)) {
    throw new SeedError(
      '확인 입력이 달라서 중단해요. 아무것도 바꾸지 않았어요.',
    );
  }
}
