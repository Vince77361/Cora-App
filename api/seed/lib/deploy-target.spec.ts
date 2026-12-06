import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  assertDeployTarget,
  confirmProduction,
  parseDeployArgs,
  readDeployProjectRef,
} from './deploy-target';
import { SeedError } from './supabase-admin';

const DEV = 'devdevdevdevdevdevd1';
const STAGING = 'stagingstagingstg1234';
const PROD = 'productionprodprod5678';
const urlOf = (ref: string) => `https://${ref}.supabase.co`;
const deployProjects = {
  staging: { projectRef: STAGING },
  production: { projectRef: PROD },
};
const ok = {
  deployEnv: 'staging',
  projectRefArg: STAGING,
  supabaseUrl: urlOf(STAGING),
  deployProjects,
  devProjectRef: DEV,
};

function messageOf(fn: () => void): string {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(SeedError);
    return (e as Error).message;
  }
  throw new Error('did not throw');
}

describe('parseDeployArgs', () => {
  it('reads both flags in separate-value and equals forms', () => {
    expect(
      parseDeployArgs(['--env', 'staging', '--project-ref', 'abc']),
    ).toEqual({ env: 'staging', projectRef: 'abc' });
    expect(parseDeployArgs(['--env=production', '--project-ref=xyz'])).toEqual({
      env: 'production',
      projectRef: 'xyz',
    });
  });

  it('leaves missing flags undefined', () => {
    expect(parseDeployArgs([])).toEqual({
      env: undefined,
      projectRef: undefined,
    });
  });

  it('refuses unknown arguments', () => {
    expect(() => parseDeployArgs(['--env', 'staging', '--force'])).toThrow(
      SeedError,
    );
    expect(() => parseDeployArgs(['staging'])).toThrow(SeedError);
  });
});

describe('assertDeployTarget', () => {
  it('allows staging when env, ref argument, file and SUPABASE_URL all agree', () => {
    expect(assertDeployTarget(ok)).toBe('staging');
  });

  it('allows production when everything agrees', () => {
    expect(
      assertDeployTarget({
        ...ok,
        deployEnv: 'production',
        projectRefArg: PROD,
        supabaseUrl: urlOf(PROD),
      }),
    ).toBe('production');
  });

  it.each([undefined, '', 'development', 'test', 'prod', 'Staging'])(
    'refuses --env %p',
    (deployEnv) => {
      expect(() => assertDeployTarget({ ...ok, deployEnv })).toThrow(SeedError);
    },
  );

  it.each([undefined, ''])('refuses a missing --project-ref %p', (arg) => {
    expect(() => assertDeployTarget({ ...ok, projectRefArg: arg })).toThrow(
      SeedError,
    );
  });

  it('refuses when the committed ref for that environment is still empty and says the owner must fill it in', () => {
    const message = messageOf(() =>
      assertDeployTarget({
        ...ok,
        deployProjects: { ...deployProjects, staging: { projectRef: '' } },
      }),
    );
    expect(message).toContain('소유자가 프로젝트를 만든 뒤');
    expect(message).toContain('seed/deploy-projects.json');
  });

  it('refuses when --project-ref differs from the committed file and shows only last four characters', () => {
    const message = messageOf(() =>
      assertDeployTarget({ ...ok, projectRefArg: 'otherotherotherotwxyz' }),
    );
    expect(message).toContain('…wxyz');
    expect(message).toContain('…1234');
    expect(message).not.toContain('otherotherother');
    expect(message).not.toContain(STAGING);
  });

  it('refuses when SUPABASE_URL points at another project and shows only last four characters', () => {
    const message = messageOf(() =>
      assertDeployTarget({ ...ok, supabaseUrl: urlOf('zzzzzzzzzzzzzzzzwxyz') }),
    );
    expect(message).toContain('…wxyz');
    expect(message).not.toContain('zzzzzzzzzzzz');
    expect(message).not.toContain(STAGING);
  });

  it.each([
    ['another domain', `https://${STAGING}.attacker.example`],
    ['http instead of https', `http://${STAGING}.supabase.co`],
    [
      'a longer host that only starts like supabase.co',
      `https://${STAGING}.supabase.co.evil.com`,
    ],
    [
      'userinfo before the real host',
      `https://${STAGING}.supabase.co@evil.com`,
    ],
    ['userinfo with the right host', `https://user:pw@${STAGING}.supabase.co`],
    ['an explicit port', `https://${STAGING}.supabase.co:8443`],
    ['an extra label', `https://x.${STAGING}.supabase.co`],
    ['two trailing dots', `https://${STAGING}.supabase.co..`],
    ['a path', `https://${STAGING}.supabase.co/rest/v1`],
    ['a query', `https://${STAGING}.supabase.co/?a=1`],
  ])(
    'refuses SUPABASE_URL with %s without echoing it',
    (_label, supabaseUrl) => {
      const message = messageOf(() =>
        assertDeployTarget({ ...ok, supabaseUrl }),
      );
      expect(message).not.toContain('attacker');
      expect(message).not.toContain('evil');
      expect(message).not.toContain('pw');
      expect(message).not.toContain(STAGING);
    },
  );

  it.each([
    ['upper case host', `https://${STAGING.toUpperCase()}.SUPABASE.CO`],
    ['one trailing dot', `https://${STAGING}.supabase.co.`],
    ['a trailing slash', `https://${STAGING}.supabase.co/`],
  ])(
    'accepts SUPABASE_URL with %s (same host after normalizing)',
    (_l, supabaseUrl) => {
      expect(assertDeployTarget({ ...ok, supabaseUrl })).toBe('staging');
    },
  );

  it('never echoes a raw --env value', () => {
    const secret = 'sbp_secretsecretsecret9999';
    const message = messageOf(() =>
      assertDeployTarget({ ...ok, deployEnv: secret }),
    );
    expect(message).not.toContain(secret);
    expect(message).not.toContain('9999');
    expect(message).toContain('staging');
    expect(message).toContain('production');
  });

  it('refuses when the committed staging and production refs are the same project', () => {
    for (const deployEnv of ['staging', 'production']) {
      const message = messageOf(() =>
        assertDeployTarget({
          ...ok,
          deployEnv,
          deployProjects: {
            staging: { projectRef: STAGING },
            production: { projectRef: STAGING },
          },
        }),
      );
      expect(message).toContain('…1234');
      expect(message).not.toContain(STAGING);
    }
  });

  it('allows both committed refs to be empty or only one to be filled in', () => {
    expect(
      assertDeployTarget({
        ...ok,
        deployProjects: {
          staging: { projectRef: STAGING },
          production: { projectRef: '' },
        },
      }),
    ).toBe('staging');
  });

  it('refuses when the other environment in the committed file names the dev project', () => {
    const message = messageOf(() =>
      assertDeployTarget({
        ...ok,
        deployProjects: {
          staging: { projectRef: STAGING },
          production: { projectRef: DEV },
        },
      }),
    );
    expect(message).toContain('개발 프로젝트');
    expect(message).not.toContain(DEV);
  });

  it('refuses a missing or malformed SUPABASE_URL', () => {
    expect(() => assertDeployTarget({ ...ok, supabaseUrl: undefined })).toThrow(
      SeedError,
    );
    expect(() =>
      assertDeployTarget({ ...ok, supabaseUrl: 'not a url' }),
    ).toThrow(SeedError);
  });

  it('refuses the dev project even when the argument, file and URL all name it', () => {
    const message = messageOf(() =>
      assertDeployTarget({
        ...ok,
        projectRefArg: DEV,
        supabaseUrl: urlOf(DEV),
        deployProjects: { ...deployProjects, staging: { projectRef: DEV } },
      }),
    );
    expect(message).toContain('개발 프로젝트');
    expect(message).toContain('…evd1');
    expect(message).not.toContain(DEV);
  });

  it('refuses the dev project when only the committed file names it', () => {
    expect(() =>
      assertDeployTarget({
        ...ok,
        deployProjects: { ...deployProjects, staging: { projectRef: DEV } },
      }),
    ).toThrow(SeedError);
  });
});

describe('confirmProduction', () => {
  it('refuses when input is not a TTY and never asks', async () => {
    const ask = jest.fn();
    await expect(
      confirmProduction({ ref: PROD, isTTY: false, ask }),
    ).rejects.toThrow(SeedError);
    expect(ask).not.toHaveBeenCalled();
  });

  it('refuses a wrong confirmation and does not echo the typed value', async () => {
    let message = '';
    try {
      await confirmProduction({
        ref: PROD,
        isTTY: true,
        ask: () => Promise.resolve('0000'),
      });
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).not.toBe('');
    expect(message).not.toContain('0000');
    expect(message).not.toContain('5678');
  });

  it('accepts the last four characters of the ref, ignoring surrounding spaces', async () => {
    await expect(
      confirmProduction({
        ref: PROD,
        isTTY: true,
        ask: () => Promise.resolve(' 5678 \n'),
      }),
    ).resolves.toBeUndefined();
  });

  it('does not reveal the answer in the prompt', async () => {
    const prompts: string[] = [];
    await confirmProduction({
      ref: PROD,
      isTTY: true,
      ask: (prompt) => {
        prompts.push(prompt);
        return Promise.resolve('5678');
      },
    });
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).not.toContain('5678');
  });
});

describe('readDeployProjectRef', () => {
  it('reads the committed file and starts out empty for both environments', () => {
    const projects = readDeployProjectRef();
    expect(Object.keys(projects).sort()).toEqual(['production', 'staging']);
    for (const env of ['staging', 'production'] as const) {
      expect(typeof projects[env].projectRef).toBe('string');
    }
  });
});

describe('setup-supabase-deploy entry point', () => {
  // 개발 .env의 값으로 다른 프로젝트를 건드리지 않도록, 이 진입점은 .env 로더를 쓰지 않는다.
  it('never loads an env file with dotenv', () => {
    const source = readFileSync(
      join(__dirname, '../../scripts/setup-supabase-deploy.ts'),
      'utf8',
    );
    expect(source).not.toMatch(/dotenv/);
  });
});
