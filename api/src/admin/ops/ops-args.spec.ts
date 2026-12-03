import { parseOpsArgs, usageLines } from './ops-args';

const ID = '11111111-1111-4111-8111-111111111111';
const who = ['--operator', '김운영', '--reason', '확인 후 처리'];

describe('parseOpsArgs', () => {
  it('parses a command with its flags, operator and reason', () => {
    const r = parseOpsArgs([
      'force-payout',
      '--collaboration',
      ID,
      '--amount',
      '30000',
      ...who,
    ]);
    expect(r).toMatchObject({
      ok: true,
      command: {
        spec: { name: 'force-payout' },
        operator: '김운영',
        reason: '확인 후 처리',
        values: { collaboration: ID, amount: 30000 },
      },
    });
  });

  it('accepts --name=value', () => {
    const r = parseOpsArgs([
      'halt',
      `--collaboration=${ID}`,
      '--operator=김운영',
      '--reason=확인',
    ]);
    expect(r.ok).toBe(true);
  });

  it('requires operator and reason for every command except show', () => {
    expect(
      parseOpsArgs(['halt', '--collaboration', ID, '--reason', '확인']),
    ).toMatchObject({
      ok: false,
      error: expect.stringContaining('--operator') as string,
    });
    expect(
      parseOpsArgs(['halt', '--collaboration', ID, '--operator', '김운영']),
    ).toMatchObject({
      ok: false,
      error: expect.stringContaining('--reason') as string,
    });
    expect(
      parseOpsArgs([
        'halt',
        '--collaboration',
        ID,
        '--operator',
        ' ',
        '--reason',
        '확인',
      ]).ok,
    ).toBe(false);
    expect(parseOpsArgs(['show', '--collaboration', ID]).ok).toBe(true);
    // 읽기 전용은 감사 기록을 남기지 않으므로 operator를 받지 않는다.
    expect(parseOpsArgs(['show', '--collaboration', ID, ...who]).ok).toBe(
      false,
    );
  });

  it('rejects unknown commands and options, duplicates and missing values', () => {
    expect(parseOpsArgs([]).ok).toBe(false);
    expect(parseOpsArgs(['drop-table', ...who]).ok).toBe(false);
    expect(
      parseOpsArgs(['halt', '--collaboration', ID, '--force', 'yes', ...who])
        .ok,
    ).toBe(false);
    expect(
      parseOpsArgs([
        'halt',
        '--collaboration',
        ID,
        '--collaboration',
        ID,
        ...who,
      ]).ok,
    ).toBe(false);
    expect(
      parseOpsArgs([
        'halt',
        '--collaboration',
        '--operator',
        '김운영',
        '--reason',
        '확인',
      ]).ok,
    ).toBe(false);
    expect(parseOpsArgs(['halt', ID, ...who]).ok).toBe(false);
  });

  it('validates ids and whole numbers', () => {
    expect(
      parseOpsArgs(['halt', '--collaboration', 'not-a-uuid', ...who]).ok,
    ).toBe(false);
    for (const amount of ['-1', '1.5', '1e3', 'abc', '']) {
      expect(
        parseOpsArgs([
          'force-payout',
          '--collaboration',
          ID,
          '--amount',
          amount,
          ...who,
        ]).ok,
      ).toBe(false);
    }
    expect(
      parseOpsArgs([
        'resume-settlement',
        '--collaboration',
        ID,
        '--views',
        '0',
        ...who,
      ]).ok,
    ).toBe(true);
  });

  it('takes confirm-evidence with a collaboration only', () => {
    expect(
      parseOpsArgs(['confirm-evidence', '--collaboration', ID, ...who]).ok,
    ).toBe(true);
    expect(parseOpsArgs(['confirm-evidence', ...who]).ok).toBe(false);
    expect(
      parseOpsArgs([
        'confirm-evidence',
        '--collaboration',
        ID,
        '--views',
        '10',
        ...who,
      ]).ok,
    ).toBe(false);
  });

  it('takes resolve-dispute with an optional views value that must be a whole number', () => {
    const plain = parseOpsArgs([
      'resolve-dispute',
      '--collaboration',
      ID,
      ...who,
    ]);
    expect(plain.ok).toBe(true);
    if (plain.ok) expect(plain.command.values.views).toBeUndefined();
    const corrected = parseOpsArgs([
      'resolve-dispute',
      '--collaboration',
      ID,
      '--views',
      '10000',
      ...who,
    ]);
    expect(corrected.ok).toBe(true);
    if (corrected.ok) expect(corrected.command.values.views).toBe(10000);
    for (const views of ['-1', '1.5', 'abc', '']) {
      expect(
        parseOpsArgs([
          'resolve-dispute',
          '--collaboration',
          ID,
          '--views',
          views,
          ...who,
        ]).ok,
      ).toBe(false);
    }
  });

  it('takes resolve-delivery with a decision that must be confirm or reject', () => {
    for (const decision of ['confirm', 'reject']) {
      const parsed = parseOpsArgs([
        'resolve-delivery',
        '--collaboration',
        ID,
        '--decision',
        decision,
        ...who,
      ]);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) expect(parsed.command.values.decision).toBe(decision);
    }
    for (const decision of ['approve', 'CONFIRM', 'refund']) {
      const bad = parseOpsArgs([
        'resolve-delivery',
        '--collaboration',
        ID,
        '--decision',
        decision,
        ...who,
      ]);
      expect(bad.ok).toBe(false);
      if (!bad.ok) expect(bad.error).toContain('confirm');
    }
    // 결정과 협업이 모두 있어야 하고 사유는 모든 돈 명령처럼 필수다.
    expect(
      parseOpsArgs(['resolve-delivery', '--collaboration', ID, ...who]).ok,
    ).toBe(false);
    expect(
      parseOpsArgs([
        'resolve-delivery',
        '--collaboration',
        ID,
        '--decision',
        'confirm',
        '--operator',
        '김운영',
      ]).ok,
    ).toBe(false);
  });

  it('shows the optional flag in brackets in the usage lines', () => {
    expect(usageLines().join('\n')).toMatch(/\[--views </);
  });

  it('knows every command of the plan', () => {
    for (const [name, flag] of [
      ['halt', 'collaboration'],
      ['resume', 'collaboration'],
      ['force-refund', 'collaboration'],
      ['retry-payout', 'payout'],
      ['retry-refund', 'refund'],
      ['refund-payment', 'payment'],
    ]) {
      expect(parseOpsArgs([name, `--${flag}`, ID, ...who]).ok).toBe(true);
    }
  });

  it('parses the operator account commands with login, name and role', () => {
    expect(
      parseOpsArgs([
        'operator-add',
        '--login',
        'kim.ops',
        '--name',
        '김운영',
        '--role',
        'ADMIN',
        ...who,
      ]),
    ).toMatchObject({
      ok: true,
      command: {
        spec: { name: 'operator-add', cliOnly: true },
        values: { login: 'kim.ops', name: '김운영', role: 'ADMIN' },
      },
    });
    for (const name of ['operator-disable', 'operator-reset']) {
      expect(parseOpsArgs([name, '--login', 'kim.ops', ...who])).toMatchObject({
        ok: true,
        command: { spec: { name, cliOnly: true } },
      });
      // 계정 명령도 감사 기록을 남기므로 --operator·--reason이 필수다.
      expect(parseOpsArgs([name, '--login', 'kim.ops']).ok).toBe(false);
    }
  });

  it('does not accept --operator-id from the command line', () => {
    for (const flag of [['--operator-id', ID], [`--operator-id=${ID}`]]) {
      const r = parseOpsArgs(['halt', '--collaboration', ID, ...flag, ...who]);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toContain('--operator-id');
    }
    // 명령줄로 읽은 명령에는 운영자 계정 id가 없다(관리자 웹 서비스만 채운다).
    const ok = parseOpsArgs(['halt', '--collaboration', ID, ...who]);
    expect(ok.ok && ok.command.operatorId).toBeFalsy();
    expect(ok.ok && 'operatorId' in ok.command).toBe(false);
  });

  it('lists cli-only commands in usage but marks them as server-only', () => {
    const lines = usageLines();
    for (const name of ['operator-add', 'operator-disable', 'operator-reset']) {
      const line = lines.find((l) => l.startsWith(`  ${name} `));
      expect(line).toBeDefined();
      expect(line).toContain('(서버 전용)');
    }
    const halt = lines.find((l) => l.startsWith('  halt '));
    expect(halt).toBeDefined();
    expect(halt).not.toContain('서버 전용');
  });

  describe('place link commands', () => {
    it('parses place-link-revoke and place-link-link with their flags', () => {
      expect(
        parseOpsArgs(['place-link-revoke', '--link', ID, ...who]),
      ).toMatchObject({
        ok: true,
        command: {
          spec: { name: 'place-link-revoke', cliOnly: true },
          values: { link: ID },
        },
      });
      expect(
        parseOpsArgs([
          'place-link-link',
          '--store',
          ID,
          '--source',
          'NAVER_PLACE',
          '--external',
          'Ab12',
          ...who,
        ]),
      ).toMatchObject({
        ok: true,
        command: {
          spec: { name: 'place-link-link', cliOnly: true },
          values: { store: ID, source: 'NAVER_PLACE', external: 'Ab12' },
        },
      });
    });

    it('requires --operator and --reason for both place link commands', () => {
      const revoke = ['place-link-revoke', '--link', ID];
      const link = [
        'place-link-link',
        '--store',
        ID,
        '--source',
        'POST_URL',
        '--external',
        'https://blog.naver.com/a/1',
      ];
      for (const base of [revoke, link]) {
        expect(parseOpsArgs([...base, '--reason', '확인']).ok).toBe(false);
        expect(parseOpsArgs([...base, '--operator', '김운영']).ok).toBe(false);
        expect(parseOpsArgs([...base, ...who]).ok).toBe(true);
      }
    });

    it('refuses an unknown source and a malformed id', () => {
      const bad = parseOpsArgs([
        'place-link-link',
        '--store',
        ID,
        '--source',
        'naver_place',
        '--external',
        '1',
        ...who,
      ]);
      expect(bad.ok).toBe(false);
      if (!bad.ok) expect(bad.error).toContain('NAVER_PLACE');
      expect(
        parseOpsArgs(['place-link-revoke', '--link', 'abc', ...who]).ok,
      ).toBe(false);
    });
  });
});
