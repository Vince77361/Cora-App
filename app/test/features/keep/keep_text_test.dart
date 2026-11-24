import 'package:cora/features/keep/domain/keep_entry.dart';
import 'package:cora/features/keep/presentation/keep_text.dart';
import 'package:cora/features/onboarding/domain/user_role.dart';
import 'package:cora/features/retrospective/domain/retro_chip.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fake_keep_repository.dart';

void main() {
  test('titles the keep list by role', () {
    expect(keepTitle(UserRole.creator), '다시 만나고 싶은 브랜드');
    expect(keepTitle(UserRole.brand), '다시 만나고 싶은 크리에이터');
    expect(keepTitle(UserRole.store), '다시 만나고 싶은 크리에이터');
  });

  test('describes each keep status the way the canvas does', () {
    String line({
      KeepKind kind = KeepKind.dropped,
      KeepDropReason? reason,
      bool retro = false,
    }) => statusLine(
      keepEntry(kind: kind, dropReason: reason, hasRetrospective: retro),
    );

    expect(line(kind: KeepKind.completed, retro: true), '협업 완료, 비공개 회고 저장됨');
    expect(line(kind: KeepKind.completed), '협업 완료');
    expect(line(reason: KeepDropReason.schedule), '일정이 맞지 않아 무산');
    expect(line(reason: KeepDropReason.budget), '예산이 맞지 않아 무산');
    expect(line(reason: KeepDropReason.direction), '방향이 달라 무산');
    expect(line(reason: KeepDropReason.other), '기타 사유로 무산');
    expect(line(reason: KeepDropReason.endedByOther), '협의가 끝나 무산');
    expect(line(reason: KeepDropReason.cancelledInProgress), '진행 중 취소');
    expect(line(reason: KeepDropReason.missedDeadline), '기한 안에 올리지 못함');
    expect(line(reason: KeepDropReason.haltedRefund), '진행 중 중단');
  });

  test('labels the retro chips and swaps brand understanding for stores', () {
    expect(retroChipLabel(RetroChip.freedom, storeOwner: false), '촬영 방식의 자유');
    expect(
      retroChipLabel(RetroChip.paymentPromise, storeOwner: false),
      '정산 약속',
    );
    expect(retroChipLabel(RetroChip.quality, storeOwner: false), '콘텐츠 완성도');
    expect(
      retroChipLabel(RetroChip.understanding, storeOwner: false),
      '브랜드 이해',
    );
    expect(retroChipLabel(RetroChip.understanding, storeOwner: true), '가게 이해');
    expect(retroChipLabel(RetroChip.terms, storeOwner: true), '조건');
    // 여덟 개씩 두 역할이 겹치지 않고 열여섯 개 모두 이름이 있다.
    final all = [
      ...chipsFor(RetroRole.creator).good,
      ...chipsFor(RetroRole.creator).change,
      ...chipsFor(RetroRole.commissioner).good,
      ...chipsFor(RetroRole.commissioner).change,
    ];
    expect(all.toSet(), RetroChip.values.toSet());
    for (final chip in all) {
      expect(retroChipLabel(chip, storeOwner: false), isNotEmpty);
    }
  });

  test(
    'lists four good and four change chips for each role in canvas order',
    () {
      final creator = chipsFor(RetroRole.creator);
      expect(creator.good, [
        RetroChip.freedom,
        RetroChip.fastFeedback,
        RetroChip.accurateInfo,
        RetroChip.paymentPromise,
      ]);
      expect(creator.change, [
        RetroChip.delivery,
        RetroChip.trialPeriod,
        RetroChip.revisionCount,
        RetroChip.creatorResponseSpeed,
      ]);
      final commissioner = chipsFor(RetroRole.commissioner);
      expect(
        [
          for (final c in commissioner.good)
            retroChipLabel(c, storeOwner: false),
        ],
        ['콘텐츠 완성도', '일정 준수', '소통', '브랜드 이해'],
      );
      expect(
        [
          for (final c in commissioner.change)
            retroChipLabel(c, storeOwner: false),
        ],
        ['일정', '수정 과정', '소통 속도', '조건'],
      );
    },
  );

  test('asks whether to meet again by the kind of counterpart', () {
    expect(wantAgainQuestion(CounterpartKind.brand), '이 브랜드와 다시 만날래요?');
    expect(wantAgainQuestion(CounterpartKind.store), '이 가게와 다시 만날래요?');
    expect(wantAgainQuestion(CounterpartKind.creator), '이 크리에이터와 다시 만날래요?');
  });

  test('names each next step', () {
    String label(NextActionKind kind) =>
        nextActionLabel(NextAction(kind: kind, targetId: 'x'));
    expect(label(NextActionKind.sendOffer), '오퍼 보내기');
    expect(label(NextActionKind.likeCreator), '관심 보내기');
    expect(label(NextActionKind.likeCampaign), '관심 보내기');
    expect(label(NextActionKind.applyStore), '지원하기');
  });

  test('shows a missing date or fee as 아직 없어요', () {
    expect(availableFromLabel(null), '아직 없어요');
    expect(hopeFeeLabel(null), '아직 없어요');
    expect(availableFromLabel(DateTime(2026, 12, 1)), '12월 1일 이후');
    expect(hopeFeeLabel(400000), '40만 원');
    expect(hopeFeeLabel(250000), '25만 원');
    expect(hopeFeeLabel(15000), '15,000원');
  });
}
