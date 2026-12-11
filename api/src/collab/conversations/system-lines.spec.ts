import { renderSystemLine, SYSTEM_CODES } from './system-lines';

const COMMISSIONER = { userId: 'brand-1', role: 'COMMISSIONER' as const };
const CREATOR = { userId: 'creator-1', role: 'CREATOR' as const };

describe('renderSystemLine', () => {
  it('renders the proposal line differently for the proposer and the other side', () => {
    const params = { name: '하루 한 컵', version: 2, proposerId: 'creator-1' };
    expect(renderSystemLine('TERMS_PROPOSED', params, CREATOR)).toBe(
      '조건 버전 2를 제안했어요.',
    );
    expect(renderSystemLine('TERMS_PROPOSED', params, COMMISSIONER)).toBe(
      '하루 한 컵님이 조건 버전 2를 제안했어요.',
    );
  });

  it('shows each side the name of the other side on a match', () => {
    const params = { commissionerName: '느린결', creatorName: '하루 한 컵' };
    expect(renderSystemLine('MATCHED', params, COMMISSIONER)).toBe(
      '하루 한 컵님과 서로 관심이 닿았어요. 조건 버전 1이 만들어졌어요.',
    );
    expect(renderSystemLine('MATCHED', params, CREATOR)).toBe(
      '느린결님과 서로 관심이 닿았어요. 조건 버전 1이 만들어졌어요.',
    );
  });

  it('words an offer accepted by the creator and a counter-proposal accepted by the store differently', () => {
    expect(
      renderSystemLine(
        'OFFER_ACCEPTED',
        { by: 'CREATOR', name: '하루 한 컵' },
        COMMISSIONER,
      ),
    ).toBe('하루 한 컵님이 오퍼를 수락했어요.');
    expect(
      renderSystemLine(
        'OFFER_ACCEPTED',
        { by: 'COMMISSIONER', name: '한그릇 라멘' },
        CREATOR,
      ),
    ).toBe('한그릇 라멘이 제안을 수락했어요.');
    expect(
      renderSystemLine(
        'OFFER_ACCEPTED',
        { by: 'COMMISSIONER', name: '카페' },
        CREATOR,
      ),
    ).toBe('카페가 제안을 수락했어요.');
  });

  it('renders the plain lines from the copy table', () => {
    const p = { name: '느린결', version: 3 };
    expect(renderSystemLine('TERMS_CONFIRMED', p, CREATOR)).toBe(
      '느린결님이 조건 버전 3을 확인했어요.',
    );
    expect(renderSystemLine('TERMS_AGREED', p, CREATOR)).toBe(
      '양쪽이 조건 버전 3을 확인했어요.',
    );
    expect(renderSystemLine('CREATOR_CONSENTED', p, COMMISSIONER)).toBe(
      '느린결님이 계약에 동의했어요.',
    );
    expect(renderSystemLine('CONSENT_VOIDED', {}, CREATOR)).toBe(
      '조건이 바뀌어 계약 동의가 취소됐어요.',
    );
    expect(renderSystemLine('CONTRACT_CONCLUDED', {}, CREATOR)).toBe(
      '계약이 체결됐어요.',
    );
  });

  it('shows the one who accepted a request a self form and the other side the name', () => {
    const params = { name: '느린결', byId: 'brand-1' };
    expect(renderSystemLine('REQUEST_ACCEPTED', params, COMMISSIONER)).toBe(
      '대화를 수락했어요.',
    );
    expect(renderSystemLine('REQUEST_ACCEPTED', params, CREATOR)).toBe(
      '느린결님이 대화를 수락했어요.',
    );
  });

  it('keeps the named form for an accepted-request line saved before the acceptor was recorded', () => {
    expect(
      renderSystemLine('REQUEST_ACCEPTED', { name: '느린결' }, COMMISSIONER),
    ).toBe('느린결님이 대화를 수락했어요.');
  });

  it('picks the particle after a version number by how the digit is read', () => {
    const at = (version: number) => ({ name: '느린결', version });
    expect(renderSystemLine('TERMS_CONFIRMED', at(1), CREATOR)).toBe(
      '느린결님이 조건 버전 1을 확인했어요.',
    );
    expect(renderSystemLine('TERMS_CONFIRMED', at(2), CREATOR)).toBe(
      '느린결님이 조건 버전 2를 확인했어요.',
    );
    expect(renderSystemLine('TERMS_AGREED', at(2), CREATOR)).toBe(
      '양쪽이 조건 버전 2를 확인했어요.',
    );
    expect(renderSystemLine('TERMS_AGREED', at(10), CREATOR)).toBe(
      '양쪽이 조건 버전 10을 확인했어요.',
    );
  });

  it('words a sent offer, a new version and an ended offer for each side', () => {
    // 제안 단계 방의 줄은 보는 사람과 상관없이 같은 글이고, 이름은 보낸 쪽(가게면 가게 이름, 크리에이터면 활동 이름)이다.
    for (const viewer of [COMMISSIONER, CREATOR]) {
      expect(
        renderSystemLine('OFFER_SENT', { name: '한그릇 라멘' }, viewer),
      ).toBe('한그릇 라멘님이 제안을 보냈어요.');
      expect(
        renderSystemLine('OFFER_SENT', { name: '하루 한 컵' }, viewer),
      ).toBe('하루 한 컵님이 제안을 보냈어요.');
      expect(
        renderSystemLine(
          'OFFER_VERSION',
          { name: '하루 한 컵', version: 2 },
          viewer,
        ),
      ).toBe('하루 한 컵님이 판본 2를 보냈어요.');
      expect(
        renderSystemLine(
          'OFFER_VERSION',
          { name: '한그릇 라멘', version: 3 },
          viewer,
        ),
      ).toBe('한그릇 라멘님이 판본 3을 보냈어요.');
      expect(renderSystemLine('OFFER_ENDED', {}, viewer)).toBe(
        '제안이 종료됐어요.',
      );
    }
  });

  it('keeps the offer line codes after the existing codes', () => {
    // 다른 계획(운영자 줄)이 그 뒤에 이어 붙이므로, 새 코드는 기존 마지막 코드(DROPPED) 바로 뒤에 순서대로 있어야 한다.
    const after = SYSTEM_CODES.indexOf('DROPPED') + 1;
    expect(SYSTEM_CODES.slice(after, after + 3)).toEqual([
      'OFFER_SENT',
      'OFFER_VERSION',
      'OFFER_ENDED',
    ]);
  });

  it('renders an operator note as Cora operations team for both sides', () => {
    // 운영자는 방의 참여자가 아니고 이름도 드러내지 않는다: 보는 사람이 누구든 같은 글이다(설계 6.2, R12).
    for (const viewer of [COMMISSIONER, CREATOR]) {
      expect(
        renderSystemLine(
          'OPERATOR_NOTE',
          { text: '두 분 모두 확인 부탁드려요.' },
          viewer,
        ),
      ).toBe('Cora 운영팀: 두 분 모두 확인 부탁드려요.');
    }
    // 다른 계획이 뒤에 이어 붙이므로 운영자 줄은 제안 단계 줄 바로 뒤, 목록 끝에 있다.
    expect(SYSTEM_CODES[SYSTEM_CODES.indexOf('OFFER_ENDED') + 1]).toBe(
      'OPERATOR_NOTE',
    );
  });

  it('tells the one who dropped and the other side apart without a reason', () => {
    const params = { droppedById: 'creator-1' };
    expect(renderSystemLine('DROPPED', params, CREATOR)).toBe(
      '협의를 그만뒀어요.',
    );
    expect(renderSystemLine('DROPPED', params, COMMISSIONER)).toBe(
      '이번에는 함께하기 어렵대요.',
    );
  });

  describe('a deleted user', () => {
    const DELETED = new Set(['deleted-1']);
    const view = (role: 'COMMISSIONER' | 'CREATOR', deleted = DELETED) => ({
      userId: role === 'CREATOR' ? 'creator-1' : 'brand-1',
      role,
      deletedUserIds: deleted,
      partyIds: { COMMISSIONER: 'brand-1', CREATOR: 'creator-1' },
    });

    it('hides the copied name on lines that carry the actor id', () => {
      const viewer = view('COMMISSIONER');
      expect(
        renderSystemLine(
          'OFFER_SENT',
          { name: '하루 한 컵', actorUserId: 'deleted-1' },
          viewer,
        ),
      ).toBe('탈퇴한 사용자님이 제안을 보냈어요.');
      expect(
        renderSystemLine(
          'OFFER_VERSION',
          { name: '하루 한 컵', actorUserId: 'deleted-1', version: 2 },
          viewer,
        ),
      ).toBe('탈퇴한 사용자님이 판본 2를 보냈어요.');
      expect(
        renderSystemLine(
          'OFFER_ACCEPTED',
          { by: 'CREATOR', name: '하루 한 컵', actorUserId: 'deleted-1' },
          viewer,
        ),
      ).toBe('탈퇴한 사용자님이 오퍼를 수락했어요.');
    });

    it('keeps the name when the actor is someone else or nobody is deleted', () => {
      const params = { name: '하루 한 컵', actorUserId: 'creator-1' };
      expect(renderSystemLine('OFFER_SENT', params, view('COMMISSIONER'))).toBe(
        '하루 한 컵님이 제안을 보냈어요.',
      );
      expect(
        renderSystemLine(
          'OFFER_SENT',
          { name: '하루 한 컵', actorUserId: 'deleted-1' },
          COMMISSIONER,
        ),
      ).toBe('하루 한 컵님이 제안을 보냈어요.');
    });

    it('hides the name on old lines when the line itself says who it was', () => {
      // 옛 줄은 actorUserId가 없다: 수락한 쪽(by)과 id가 담긴 줄은 방의 두 사람으로 알 수 있다.
      const viewer = {
        ...view('COMMISSIONER'),
        deletedUserIds: new Set(['creator-1']),
      };
      expect(
        renderSystemLine(
          'OFFER_ACCEPTED',
          { by: 'CREATOR', name: '하루 한 컵' },
          viewer,
        ),
      ).toBe('탈퇴한 사용자님이 오퍼를 수락했어요.');
      expect(
        renderSystemLine(
          'MATCHED',
          { commissionerName: '느린결', creatorName: '하루 한 컵' },
          viewer,
        ),
      ).toBe(
        '탈퇴한 사용자님과 서로 관심이 닿았어요. 조건 버전 1이 만들어졌어요.',
      );
      // id가 담긴 옛 줄(byId, proposerId)과 크리에이터 줄도 가린다.
      expect(
        renderSystemLine(
          'REQUEST_ACCEPTED',
          { name: '하루 한 컵', byId: 'creator-1' },
          viewer,
        ),
      ).toBe('탈퇴한 사용자님이 대화를 수락했어요.');
      expect(
        renderSystemLine(
          'TERMS_PROPOSED',
          { name: '하루 한 컵', version: 2, proposerId: 'creator-1' },
          viewer,
        ),
      ).toBe('탈퇴한 사용자님이 조건 버전 2를 제안했어요.');
      expect(
        renderSystemLine('CREATOR_CONSENTED', { name: '하루 한 컵' }, viewer),
      ).toBe('탈퇴한 사용자님이 계약에 동의했어요.');
      // 누구의 이름인지 줄에서 알 수 없는 옛 줄은 가리지 않는다(엉뚱한 사람의 이름을 가리지 않으려고).
      expect(
        renderSystemLine('OFFER_SENT', { name: '한그릇 라멘' }, viewer),
      ).toBe('한그릇 라멘님이 제안을 보냈어요.');
    });
  });
});
