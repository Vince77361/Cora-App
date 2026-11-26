import 'package:cora/features/offer_terms/domain/offer_terms.dart';
import 'package:cora/features/proposals/domain/proposal.dart';
import 'package:cora/features/proposals/presentation/proposal_text.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fake_proposal_repository.dart';

/// 줄을 묶는 보이지 않는 문자를 걷어 낸 글.
String _plain(String text) =>
    text.replaceAll('\u2060', '').replaceAll('\u00A0', ' ');

void main() {
  test('writes each proposal row like the canvas', () {
    expect(rowSubtitle(proposalRow()), '역제안 · 판본 2 · 카드뉴스 1편');
    expect(
      rowSubtitle(
        proposalRow(
          group: ProposalGroup.waiting,
          counter: false,
          version: 1,
          daysLeft: 2,
          format: ContentFormat.reels,
        ),
      ),
      '판본 1 · 릴스 1편 · 2일 안에 답이 와요',
    );
    expect(
      rowSubtitle(
        proposalRow(
          group: ProposalGroup.waiting,
          counter: false,
          version: 1,
          format: ContentFormat.reels,
        ),
      ),
      '판본 1 · 릴스 1편',
    );
    expect(
      rowSubtitle(
        proposalRow(
          group: ProposalGroup.ended,
          endKind: ProposalEndKind.agreed,
        ),
      ),
      '합의 완료 · 계약으로 이동',
    );
    expect(
      rowSubtitle(
        proposalRow(
          group: ProposalGroup.ended,
          endKind: ProposalEndKind.ended,
          endReason: EndReason.schedule,
        ),
      ),
      '일정이 맞지 않아 종료',
    );
  });

  test('writes today for less than a day left', () {
    expect(
      rowSubtitle(
        proposalRow(
          group: ProposalGroup.waiting,
          counter: false,
          version: 1,
          daysLeft: 0,
          format: ContentFormat.reels,
        ),
      ),
      '판본 1 · 릴스 1편 · 오늘 안에 답이 와요',
    );
  });

  test('writes every way a proposal can end', () {
    expect(endedText(ProposalEndKind.ended, EndReason.terms), '조건이 맞지 않아 종료');
    expect(
      endedText(ProposalEndKind.ended, EndReason.otherPartner),
      '다른 분과 진행해 종료',
    );
    expect(endedText(ProposalEndKind.ended, EndReason.noReason), '종료');
    // 상대가 차단해 끝난 제안도 사유가 오지 않는다. 사유를 모르는 끝은 `협의 종료`다(설계 R14).
    expect(endedText(ProposalEndKind.ended, null), '협의 종료');
    expect(endedText(ProposalEndKind.expired, null), '기한이 지나 종료');
  });

  test('picks the badge by group and how it ended', () {
    expect(rowBadge(proposalRow()), '응답하기');
    expect(rowBadge(proposalRow(group: ProposalGroup.waiting)), '대기');
    expect(
      rowBadge(
        proposalRow(
          group: ProposalGroup.ended,
          endKind: ProposalEndKind.agreed,
        ),
      ),
      '완료',
    );
    expect(
      rowBadge(
        proposalRow(
          group: ProposalGroup.ended,
          endKind: ProposalEndKind.expired,
        ),
      ),
      '종료',
    );
  });

  test('labels the four end reasons', () {
    expect(endReasonLabel(EndReason.schedule), '일정이 맞지 않아요');
    expect(endReasonLabel(EndReason.terms), '조건이 맞지 않아요');
    expect(endReasonLabel(EndReason.otherPartner), '다른 분과 진행해요');
    expect(endReasonLabel(EndReason.noReason), '이유 없이 종료');
  });

  test('writes a block only to the side that blocked', () {
    expect(
      endedText(ProposalEndKind.ended, null, endedByMyBlock: true),
      '차단해서 종료',
    );
    expect(
      rowSubtitle(
        proposalRow(
          group: ProposalGroup.ended,
          endKind: ProposalEndKind.ended,
          endedByMyBlock: true,
        ),
      ),
      '차단해서 종료',
    );
    expect(
      rowSubtitle(
        proposalRow(group: ProposalGroup.ended, endKind: ProposalEndKind.ended),
      ),
      '협의 종료',
    );
  });

  test(
    'adds the seen mark to a waiting row only when the other side saw the latest version',
    () {
      String waiting({int? daysLeft, int version = 1, bool seen = true}) =>
          _plain(
            rowSubtitle(
              proposalRow(
                group: ProposalGroup.waiting,
                counter: false,
                version: version,
                daysLeft: daysLeft,
                format: ContentFormat.reels,
                seenByCounterpart: seen,
              ),
            ),
          );
      expect(waiting(daysLeft: 2), '판본 1 · 릴스 1편 · 2일 안에 답이 와요 · 상대가 봤어요');
      expect(waiting(), '판본 1 · 릴스 1편 · 상대가 봤어요');
      // 아직 안 봤거나(새 판본을 내면 서버가 false로 돌린다) 내 차례·끝난 줄에는 붙지 않는다.
      expect(
        waiting(daysLeft: 2, version: 2, seen: false),
        '판본 2 · 릴스 1편 · 2일 안에 답이 와요',
      );
      expect(
        rowSubtitle(proposalRow(seenByCounterpart: true)),
        '역제안 · 판본 2 · 카드뉴스 1편',
      );
      expect(
        rowSubtitle(
          proposalRow(
            group: ProposalGroup.ended,
            endKind: ProposalEndKind.agreed,
            seenByCounterpart: true,
          ),
        ),
        '합의 완료 · 계약으로 이동',
      );
    },
  );

  test('keeps the seen mark on one line', () {
    final row = rowSubtitle(
      proposalRow(
        group: ProposalGroup.waiting,
        counter: false,
        version: 1,
        daysLeft: 6,
        seenByCounterpart: true,
      ),
    );
    // 꼬리 안에는 줄을 바꿀 수 있는 자리(보통 띄어쓰기)가 없다.
    expect(row.substring(row.lastIndexOf(' · ') + 3).contains(' '), isFalse);
  });

  test('writes when the other side saw a waiting proposal in Korea time', () {
    final waiting = proposalDetail(
      group: ProposalGroup.waiting,
      seenAt: DateTime.utc(2026, 11, 26, 0, 5),
    );
    expect(seenLine(waiting), '상대가 봤어요 · 11월 26일 09:05');
    expect(seenLine(proposalDetail(group: ProposalGroup.waiting)), isNull);
    // 끝나거나 내 차례가 된 제안에는 보이지 않는다(서버는 기록을 남겨 둔다).
    expect(
      seenLine(
        proposalDetail(
          group: ProposalGroup.ended,
          endKind: ProposalEndKind.agreed,
          seenAt: DateTime.utc(2026, 11, 26, 0, 5),
        ),
      ),
      isNull,
    );
    expect(
      seenLine(proposalDetail(seenAt: DateTime.utc(2026, 11, 26, 0, 5))),
      isNull,
    );
  });
}
