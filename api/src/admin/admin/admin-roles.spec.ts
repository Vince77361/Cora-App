import { OperatorRole } from '@prisma/client';
import { COMMAND_SPECS } from '../ops/commands/command-specs';
import {
  canRun,
  MONEY_COMMANDS,
  needsStepUp,
  ROLE_COMMANDS,
} from './admin-roles';

const VIEWER = ['show'];
const OPERATOR_ONLY = [
  'halt',
  'resume',
  'resolve-report',
  'unhide-content',
  'delete-content',
  'resolve-content-reports',
  'clear-creator-text',
  // 유튜브 채널 묶기 해제. 돈을 움직이지 않으니 OPERATOR도 한다.
  'unbind-channel',
  'suspend-user',
  'suspend-reported-user',
  'unsuspend-user',
  'show-conversation',
  'post-note',
  'retry-payout',
  'retry-refund',
];
const MONEY = [
  'force-refund',
  'force-payout',
  'refund-payment',
  'resume-settlement',
  'confirm-evidence',
  'resolve-dispute',
  'resolve-delivery',
];

describe('admin roles', () => {
  it('matches the role table of the design exactly', () => {
    expect([...ROLE_COMMANDS.VIEWER].sort()).toEqual([...VIEWER].sort());
    expect([...ROLE_COMMANDS.OPERATOR].sort()).toEqual(
      [...VIEWER, ...OPERATOR_ONLY].sort(),
    );
    expect([...ROLE_COMMANDS.ADMIN].sort()).toEqual(
      [...VIEWER, ...OPERATOR_ONLY, ...MONEY].sort(),
    );
    expect([...MONEY_COMMANDS].sort()).toEqual([...MONEY].sort());
  });

  it('lets each role run only its own commands and denies everything else', () => {
    expect(canRun('VIEWER', 'show')).toBe(true);
    expect(canRun('VIEWER', 'halt')).toBe(false);
    expect(canRun('OPERATOR', 'halt')).toBe(true);
    expect(canRun('OPERATOR', 'clear-creator-text')).toBe(true);
    // 채널 묶기 해제는 돈 명령이 아니다: 보기 역할은 못 하고, 운영자·관리자는 하며, 인증 코드 확인이 없다.
    expect(canRun('VIEWER', 'unbind-channel')).toBe(false);
    expect(canRun('OPERATOR', 'unbind-channel')).toBe(true);
    expect(canRun('ADMIN', 'unbind-channel')).toBe(true);
    expect(needsStepUp('unbind-channel')).toBe(false);
    for (const name of [
      'unhide-content',
      'delete-content',
      'resolve-content-reports',
    ]) {
      // resolve-report와 같은 역할: 운영자·관리자는 실행하고 보기 역할은 못 한다.
      expect(canRun('VIEWER', name)).toBe(false);
      expect(canRun('OPERATOR', name)).toBe(
        canRun('OPERATOR', 'resolve-report'),
      );
      expect(canRun('ADMIN', name)).toBe(true);
      expect(needsStepUp(name)).toBe(false);
    }
    expect(canRun('OPERATOR', 'force-payout')).toBe(false);
    expect(canRun('OPERATOR', 'resolve-delivery')).toBe(false);
    expect(canRun('ADMIN', 'resolve-delivery')).toBe(true);
    // 표에 없는 명령·역할은 거절이다(deny-by-default).
    for (const role of ['VIEWER', 'OPERATOR', 'ADMIN'] as OperatorRole[]) {
      expect(canRun(role, 'operator-add')).toBe(false);
      expect(canRun(role, 'drop-everything')).toBe(false);
      expect(canRun(role, 'constructor')).toBe(false);
      expect(canRun(role, '__proto__')).toBe(false);
    }
    expect(canRun('ROOT' as OperatorRole, 'show')).toBe(false);
    expect(canRun('constructor' as OperatorRole, 'show')).toBe(false);
  });

  it('asks for a step-up code for the seven money commands only', () => {
    for (const name of MONEY) expect(needsStepUp(name)).toBe(true);
    for (const name of [...VIEWER, ...OPERATOR_ONLY, 'operator-add']) {
      expect(needsStepUp(name)).toBe(false);
    }
  });

  it('puts every web command of the specs in the admin role and no cli-only command in any role', () => {
    for (const spec of COMMAND_SPECS) {
      for (const role of Object.keys(ROLE_COMMANDS) as OperatorRole[]) {
        if (spec.cliOnly) expect(canRun(role, spec.name)).toBe(false);
      }
      if (!spec.cliOnly) expect(canRun('ADMIN', spec.name)).toBe(true);
    }
  });
});
