// command-form.js의 버튼 결정·실행 버튼 켜기 규칙을 Node 내장 시험기로 확인한다:
//   node --test admin-web/command-form.test.mjs
// 화면(DOM)은 브라우저에서만 돈다. 여기서는 DOM 없이 도는 순수 함수만 본다.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DELIVERY_DISPUTED,
  MONEY_TARGET_MISSING,
  buildRequestBody,
  confirmTargetOf,
  decideCommandButtons,
  formProblems,
  reasonProblem,
  targetMatches,
} from './command-form.js';

const COLLAB = '1a2b3c4d-0000-4000-8000-00000000abcd';

const spec = (name, flags, extra = {}) => ({
  name,
  summary: `${name} 요약`,
  readOnly: false,
  needsStepUp: false,
  flags,
  ...extra,
});
const collabFlag = { name: 'collaboration', kind: 'uuid', help: '협업 id', optional: false, choices: null };
const SHOW = spec('show', [collabFlag], { readOnly: true });
const HALT = spec('halt', [collabFlag]);
const RESUME = spec('resume', [collabFlag]);
const RESOLVE_REPORT = spec('resolve-report', [
  { name: 'report', kind: 'uuid', help: '신고 id', optional: false, choices: null },
]);
const FORCE_REFUND = spec('force-refund', [collabFlag], { needsStepUp: true });
const FORCE_PAYOUT = spec(
  'force-payout',
  [collabFlag, { name: 'amount', kind: 'int', help: '지급액(원, 보관액 이하)', optional: false, choices: null }],
  { needsStepUp: true },
);
const RESOLVE_DISPUTE = spec(
  'resolve-dispute',
  [collabFlag, { name: 'views', kind: 'int', help: '고친 조회수', optional: true, choices: null }],
  { needsStepUp: true },
);
const REFUND_PAYMENT = spec(
  'refund-payment',
  [{ name: 'payment', kind: 'uuid', help: '결제 id', optional: false, choices: null }],
  { needsStepUp: true },
);
const RESOLVE_DELIVERY = spec(
  'resolve-delivery',
  [collabFlag, { name: 'decision', kind: 'text', help: 'confirm 또는 reject', optional: false, choices: ['confirm', 'reject'] }],
  { needsStepUp: true },
);

const CLEAR_CREATOR_TEXT = spec('clear-creator-text', [
  { name: 'user', kind: 'uuid', help: '크리에이터의 사용자 id', optional: false, choices: null },
  { name: 'field', kind: 'text', help: 'bio(소개) 또는 blog(블로그 아이디)', optional: false, choices: ['bio', 'blog'] },
]);

const SUSPEND_USER = spec('suspend-user', [
  { name: 'user', kind: 'uuid', help: '정지할 사용자 id', optional: false, choices: null },
]);
const UNSUSPEND_USER = spec('unsuspend-user', [
  { name: 'user', kind: 'uuid', help: '정지를 풀 사용자 id', optional: false, choices: null },
]);

const SUSPEND_REPORTED_USER = spec('suspend-reported-user', [
  { name: 'report', kind: 'uuid', help: '사용자 신고 id', optional: false, choices: null },
]);

const ADMIN_LIST = [HALT, RESUME, CLEAR_CREATOR_TEXT, SUSPEND_USER, SUSPEND_REPORTED_USER, UNSUSPEND_USER, FORCE_REFUND, FORCE_PAYOUT, RESOLVE_DELIVERY, RESOLVE_REPORT, SHOW];
const OPERATOR_LIST = [SHOW, HALT, RESUME, CLEAR_CREATOR_TEXT, SUSPEND_USER, SUSPEND_REPORTED_USER, UNSUSPEND_USER, RESOLVE_REPORT];

describe('decideCommandButtons', () => {
  it('draws the delivery dispute buttons only when the reason is DELIVERY_DISPUTED and the command is listed', () => {
    const disputed = decideCommandButtons(ADMIN_LIST, DELIVERY_DISPUTED);
    assert.deepEqual(
      disputed.delivery.map((b) => [b.label, b.spec.name, b.decision]),
      [
        ['납품 인정', 'resolve-delivery', 'confirm'],
        ['납품 불인정·환급', 'resolve-delivery', 'reject'],
      ],
    );
    for (const reason of [null, 'REPORTED', 'VIEWS_UNREADABLE', '']) {
      assert.deepEqual(decideCommandButtons(ADMIN_LIST, reason).delivery, [], String(reason));
    }
  });

  it('draws no resolve-delivery button when the command list does not include it', () => {
    const withoutIt = ADMIN_LIST.filter((c) => c.name !== 'resolve-delivery');
    const buttons = decideCommandButtons(withoutIt, DELIVERY_DISPUTED);
    assert.deepEqual(buttons.delivery, []);
    assert.equal(buttons.general.some((c) => c.name === 'resolve-delivery'), false);
    // 목록에 있어도 일반 버튼으로는 그리지 않는다(납품 이의 두 버튼으로만 연다).
    assert.equal(
      decideCommandButtons(ADMIN_LIST, null).general.some((c) => c.name === 'resolve-delivery'),
      false,
    );
  });

  it('draws only the listed write commands in the listed order, leaving out show, resolve-report, clear-creator-text and the user suspension commands', () => {
    assert.deepEqual(
      decideCommandButtons(ADMIN_LIST, null).general.map((c) => c.name),
      ['halt', 'resume', 'force-refund', 'force-payout'],
    );
    assert.deepEqual(decideCommandButtons(OPERATOR_LIST, null).general.map((c) => c.name), ['halt', 'resume']);
    assert.deepEqual(decideCommandButtons([SHOW], DELIVERY_DISPUTED), { general: [], delivery: [] });
    assert.deepEqual(decideCommandButtons(undefined, null), { general: [], delivery: [] });
  });
});

describe('reasonProblem', () => {
  it('accepts 5 to 500 characters after trimming and rejects line breaks', () => {
    assert.equal(reasonProblem('  다섯글자요  '), null);
    assert.equal(reasonProblem('가'.repeat(500)), null);
    assert.notEqual(reasonProblem('네글자요'), null);
    assert.notEqual(reasonProblem('    가나다라    '), null);
    assert.notEqual(reasonProblem('가'.repeat(501)), null);
    assert.notEqual(reasonProblem('줄을\n바꾼 사유'), null);
    assert.notEqual(reasonProblem(undefined), null);
  });
});

describe('targetMatches', () => {
  it('matches only the first 8 characters of the id, ignoring case and outer spaces', () => {
    assert.equal(targetMatches('1a2b3c4d', COLLAB), true);
    assert.equal(targetMatches(' 1A2B3C4D ', COLLAB), true);
    assert.equal(targetMatches('1a2b3c4', COLLAB), false);
    assert.equal(targetMatches('1a2b3c4d-', COLLAB), false);
    assert.equal(targetMatches('1a2b3c4e', COLLAB), false);
    assert.equal(targetMatches('', ''), false);
  });
});

describe('confirmTargetOf', () => {
  it('uses the collaboration flag, or the first id flag when there is none', () => {
    assert.deepEqual(confirmTargetOf(FORCE_PAYOUT), { flag: 'collaboration', help: '협업 id' });
    assert.deepEqual(confirmTargetOf(REFUND_PAYMENT), { flag: 'payment', help: '결제 id' });
  });
});

describe('formProblems', () => {
  const base = { values: { collaboration: COLLAB }, reason: '확인하고 멈춥니다', busy: false };

  it('enables a non-money write command with its values and a reason only', () => {
    assert.deepEqual(formProblems(HALT, base), []);
    assert.notDeepEqual(formProblems(HALT, { ...base, reason: '짧음' }), []);
    assert.notDeepEqual(formProblems(HALT, { ...base, values: { collaboration: '' } }), []);
    assert.notDeepEqual(formProblems(HALT, { ...base, busy: true }), []);
  });

  it('keeps a money command off until the 8-character id and a 6-digit code are typed', () => {
    const money = { ...base, targetConfirm: '1a2b3c4d', stepUpCode: '123456' };
    assert.deepEqual(formProblems(FORCE_REFUND, money), []);
    assert.notDeepEqual(formProblems(FORCE_REFUND, { ...money, targetConfirm: '1a2b3c4e' }), []);
    assert.notDeepEqual(formProblems(FORCE_REFUND, { ...money, targetConfirm: '' }), []);
    assert.notDeepEqual(formProblems(FORCE_REFUND, { ...money, stepUpCode: '12345' }), []);
    assert.notDeepEqual(formProblems(FORCE_REFUND, { ...money, stepUpCode: '' }), []);
    assert.notDeepEqual(formProblems(FORCE_REFUND, { ...money, busy: true }), []);
  });

  it('keeps a money command without an id flag to confirm off', () => {
    const noTarget = spec('force-something', [{ name: 'amount', kind: 'int', help: '금액', optional: false, choices: null }], {
      needsStepUp: true,
    });
    const problems = formProblems(noTarget, { ...base, values: { amount: '1000' }, stepUpCode: '123456' });
    assert.deepEqual(problems, [MONEY_TARGET_MISSING]);
  });

  it('keeps force-payout off until the amount is typed twice and both are equal', () => {
    const money = {
      ...base,
      values: { collaboration: COLLAB, amount: '30000' },
      targetConfirm: '1a2b3c4d',
      stepUpCode: '123456',
    };
    assert.deepEqual(formProblems(FORCE_PAYOUT, { ...money, amountConfirm: '30000' }), []);
    assert.notDeepEqual(formProblems(FORCE_PAYOUT, { ...money, amountConfirm: '3000' }), []);
    assert.notDeepEqual(formProblems(FORCE_PAYOUT, { ...money, amountConfirm: '' }), []);
    assert.notDeepEqual(
      formProblems(FORCE_PAYOUT, { ...money, values: { collaboration: COLLAB, amount: '3만' }, amountConfirm: '3만' }),
      [],
    );
  });

  it('checks the id and number formats and the choices of each flag', () => {
    const money = { ...base, targetConfirm: '1a2b3c4d', stepUpCode: '123456' };
    assert.deepEqual(formProblems(RESOLVE_DISPUTE, money), []);
    assert.notDeepEqual(
      formProblems(RESOLVE_DISPUTE, { ...money, values: { collaboration: COLLAB, views: '-1' } }),
      [],
    );
    assert.notDeepEqual(formProblems(HALT, { ...base, values: { collaboration: 'not-a-uuid' } }), []);
    assert.notDeepEqual(
      formProblems(RESOLVE_DELIVERY, { ...money, values: { collaboration: COLLAB, decision: 'maybe' } }),
      [],
    );
    assert.deepEqual(
      formProblems(RESOLVE_DELIVERY, { ...money, values: { collaboration: COLLAB, decision: 'reject' } }),
      [],
    );
  });
});

describe('buildRequestBody', () => {
  it('sends numbers for int flags, drops empty optional flags and adds the code only for money commands', () => {
    assert.deepEqual(
      buildRequestBody(FORCE_PAYOUT, {
        values: { collaboration: COLLAB, amount: ' 30000 ' },
        reason: '  운영 판단으로 지급  ',
        stepUpCode: '654321',
      }),
      { values: { collaboration: COLLAB, amount: 30000 }, reason: '운영 판단으로 지급', stepUpCode: '654321' },
    );
    assert.deepEqual(
      buildRequestBody(RESOLVE_DISPUTE, {
        values: { collaboration: COLLAB, views: '' },
        reason: '계산 그대로 확정',
        stepUpCode: '111111',
      }),
      { values: { collaboration: COLLAB }, reason: '계산 그대로 확정', stepUpCode: '111111' },
    );
    assert.deepEqual(
      buildRequestBody(HALT, { values: { collaboration: COLLAB }, reason: '신고 확인 중', stepUpCode: '222222' }),
      { values: { collaboration: COLLAB }, reason: '신고 확인 중' },
    );
  });
});
