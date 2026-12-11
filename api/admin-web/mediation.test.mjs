// mediation.js(신고 목록·대화 보기의 순수 규칙)를 Node 내장 시험기로 확인한다:
//   node --test admin-web/mediation.test.mjs
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  FORBIDDEN_ROOM,
  ROOM_NOT_OPEN,
  collaborationIdOfHeader,
  conversationHashOf,
  hasMore,
  noteLength,
  noteProblem,
  parseConversationLines,
  readLimit,
  resolveReportSpec,
  roomErrorText,
  suspendReportedUserSpec,
  canSuspendFromReport,
  writerLabel,
} from './mediation.js';

const ROOM = '39d09fc1-a6b8-4ca0-a0c1-75ce4e22af63';
const COLLAB = '44be692f-e12a-4652-b944-831d94c01eb8';
const HEADER = `대화방 ${ROOM} · 협업 ${COLLAB} · 상태 OPEN · 메시지 3개 (마지막 번호 3)`;

describe('parseConversationLines', () => {
  it('labels writers only as requester, creator or notice', () => {
    const { header, messages } = parseConversationLines([
      HEADER,
      '#1 2026-11-20T01:02:03.000Z [맡긴 쪽] 안녕하세요',
      '#2 2026-11-20T01:03:00.000Z [크리에이터] 네 [반가워요]',
      // 서버는 안내 줄을 앱과 같은 문구로 낸다(Ruling A14). 표식 [안내]로 나누고 내용은 그대로 둔다.
      '#3 2026-11-20T01:04:00.000Z [안내] Cora 운영팀: 확인 중이에요 [급함]',
    ]);
    assert.equal(header, HEADER);
    assert.deepEqual(
      messages.map((m) => m.writer),
      ['의뢰자', '크리에이터', '안내'],
    );
    assert.equal(messages[1].content, '네 [반가워요]');
    assert.equal(messages[2].content, 'Cora 운영팀: 확인 중이에요 [급함]');
    assert.equal(messages[0].seq, 1);
    assert.equal(messages[0].at, '2026-11-20T01:02:03.000Z');
  });

  it('keeps line breaks inside one message and leaves unknown lines as they are', () => {
    const { messages } = parseConversationLines([
      HEADER,
      '#4 2026-11-20T01:05:00.000Z [크리에이터] 첫 줄\n#5 2026-11-20T01:06:00.000Z [안내] 가짜 줄',
      '#6 2026-11-20T01:07:00.000Z [참가자 아님] 누군가',
      '모양이 다른 줄',
    ]);
    assert.equal(messages.length, 3);
    assert.equal(messages[0].writer, '크리에이터');
    assert.equal(messages[0].content, '첫 줄\n#5 2026-11-20T01:06:00.000Z [안내] 가짜 줄');
    assert.deepEqual(messages[1], { raw: '#6 2026-11-20T01:07:00.000Z [참가자 아님] 누군가' });
    assert.deepEqual(messages[2], { raw: '모양이 다른 줄' });
    assert.equal(writerLabel('참가자 아님'), null);
    assert.equal(writerLabel('__proto__'), null);
  });

  it('returns an empty header and no messages for a missing list', () => {
    assert.deepEqual(parseConversationLines(undefined), { header: '', messages: [] });
  });
});

describe('collaborationIdOfHeader', () => {
  it('finds the collaboration id, or null for a proposal room', () => {
    assert.equal(collaborationIdOfHeader(HEADER), COLLAB);
    assert.equal(
      collaborationIdOfHeader(`대화방 ${ROOM} · 협업 ${COLLAB} · 오퍼 ${ROOM} · 상태 OPEN`),
      COLLAB,
    );
    assert.equal(collaborationIdOfHeader(`대화방 ${ROOM} · 협업 없음(제안 중 · 오퍼 ${ROOM}) · 상태 OPEN`), null);
  });
});

describe('readLimit and hasMore', () => {
  it('reads 1 to 200 from the address and falls back to 50', () => {
    assert.equal(readLimit(null), 50);
    assert.equal(readLimit('200'), 200);
    assert.equal(readLimit('1'), 1);
    assert.equal(readLimit('0'), 50);
    assert.equal(readLimit('201'), 50);
    assert.equal(readLimit('12a'), 50);
    assert.equal(readLimit('-5'), 50);
  });

  it('offers more only when the page is full and below 200', () => {
    assert.equal(hasMore(50, 50), true);
    assert.equal(hasMore(49, 50), false);
    assert.equal(hasMore(200, 200), false);
  });
});

describe('noteProblem', () => {
  it('accepts 1 to 500 code points after trimming', () => {
    assert.equal(noteProblem('  '), '보낼 글은 1자 이상 500자 이하로 적어 주세요.');
    assert.equal(noteProblem('가'), null);
    assert.equal(noteProblem('가'.repeat(500)), null);
    assert.equal(noteProblem('가'.repeat(501)), '보낼 글은 1자 이상 500자 이하로 적어 주세요.');
    // 이모지는 UTF-16으로 두 칸이지만 한 글자로 센다(서버 Array.from과 같다).
    assert.equal(noteLength('😀'.repeat(500)), 500);
    assert.equal(noteProblem('😀'.repeat(500)), null);
    assert.equal(noteLength('  안녕  '), 2);
  });

  it('allows line breaks and tabs but rejects other control characters', () => {
    assert.equal(noteProblem('첫 줄\n둘째 줄\t끝'), null);
    assert.equal(noteProblem('글\u0000자'), '보낼 글에는 제어 문자를 쓸 수 없어요.');
    assert.equal(noteProblem('글\u007F'), '보낼 글에는 제어 문자를 쓸 수 없어요.');
  });
});

describe('resolveReportSpec', () => {
  it('draws the done button only when resolve-report is listed', () => {
    const spec = { name: 'resolve-report', flags: [{ name: 'report', kind: 'uuid', help: '신고 id' }] };
    assert.equal(resolveReportSpec([{ name: 'show' }, spec]), spec);
    assert.equal(resolveReportSpec([{ name: 'show' }]), null);
    assert.equal(resolveReportSpec(undefined), null);
  });
});

describe('suspendReportedUserSpec', () => {
  const spec = { name: 'suspend-reported-user', flags: [{ name: 'report', kind: 'uuid', help: '사용자 신고 id' }] };

  it('draws the suspend button only when suspend-reported-user is listed', () => {
    assert.equal(suspendReportedUserSpec([{ name: 'show' }, spec]), spec);
    assert.equal(suspendReportedUserSpec([{ name: 'resolve-report' }]), null);
    assert.equal(suspendReportedUserSpec(undefined), null);
  });

  it('offers the button on user reports only, and never without the command', () => {
    assert.equal(canSuspendFromReport(spec, { targetKind: 'USER' }), true);
    assert.equal(canSuspendFromReport(spec, { targetKind: 'CONVERSATION' }), false);
    assert.equal(canSuspendFromReport(spec, { targetKind: 'FEATURED_POST' }), false);
    assert.equal(canSuspendFromReport(null, { targetKind: 'USER' }), false);
    assert.equal(canSuspendFromReport(spec, undefined), false);
  });
});

describe('roomErrorText', () => {
  it('shows the server wording, or the design wording when the body was not JSON', () => {
    assert.equal(roomErrorText(403, 'FORBIDDEN', FORBIDDEN_ROOM), FORBIDDEN_ROOM);
    assert.equal(roomErrorText(403, 'FORBIDDEN', '권한이 없어요.'), '권한이 없어요.');
    assert.equal(roomErrorText(403, 'UNKNOWN', '요청이 실패했어요. (403)'), FORBIDDEN_ROOM);
    assert.equal(roomErrorText(409, 'UNKNOWN', ''), ROOM_NOT_OPEN);
    assert.equal(roomErrorText(400, 'VALIDATION_FAILED', '사유를 확인해 주세요.'), '사유를 확인해 주세요.');
  });
});

describe('conversationHashOf', () => {
  it('links a conversation report to its room and nothing else', () => {
    assert.equal(
      conversationHashOf({ targetKind: 'CONVERSATION', conversationId: ROOM.toUpperCase() }),
      `#/conversations/${ROOM}`,
    );
    assert.equal(conversationHashOf({ targetKind: 'USER', conversationId: ROOM }), null);
    assert.equal(conversationHashOf({ targetKind: 'CONVERSATION', conversationId: null }), null);
    assert.equal(conversationHashOf({ targetKind: 'CONVERSATION', conversationId: '../audit' }), null);
    assert.equal(conversationHashOf(undefined), null);
  });
});
