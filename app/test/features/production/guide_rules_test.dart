import 'package:cora/features/collaboration/domain/collaboration.dart';
import 'package:cora/features/production/domain/progress_action.dart';
import 'package:cora/features/production/presentation/production_text.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('progressAction', () {
    ProgressAction? act(
      CollaborationStage stage,
      CollaborationRole role, {
      bool viewBonus = false,
      bool evidenceReady = false,
      bool hasRetro = false,
    }) => progressAction(
      stage,
      role,
      viewBonus: viewBonus,
      evidenceReady: evidenceReady,
      hasRetro: hasRetro,
    );

    const creator = CollaborationRole.creator;
    const brand = CollaborationRole.commissioner;

    test('maps each stage and role to the progress action', () {
      expect(
        act(CollaborationStage.contracted, creator),
        ProgressAction.planGuide,
      );
      expect(
        act(CollaborationStage.contracted, brand),
        ProgressAction.viewGuide,
      );
      expect(
        act(CollaborationStage.guided, creator),
        ProgressAction.uploadDraft,
      );
      expect(act(CollaborationStage.guided, brand), ProgressAction.viewGuide);
      expect(
        act(CollaborationStage.reviewing, creator),
        ProgressAction.reviewDraft,
      );
      expect(
        act(CollaborationStage.reviewing, brand),
        ProgressAction.reviewDraft,
      );
      expect(
        act(CollaborationStage.approved, creator),
        ProgressAction.submitLink,
      );
      expect(
        act(CollaborationStage.approved, brand),
        ProgressAction.viewApprovedDraft,
      );
      expect(
        act(CollaborationStage.settled, creator),
        ProgressAction.writeRetro,
      );
      expect(
        act(CollaborationStage.settled, creator, hasRetro: true),
        ProgressAction.editRetro,
      );
      expect(act(CollaborationStage.settled, brand), ProgressAction.writeRetro);
    });

    test('has no action before the contract or while halted', () {
      for (final stage in [
        CollaborationStage.other,
        CollaborationStage.halted,
      ]) {
        expect(act(stage, creator), isNull);
        expect(act(stage, brand), isNull);
      }
    });

    test('labels every action with the design table wording', () {
      expect(progressActionLabel(ProgressAction.planGuide), '기획 방향 정하기');
      expect(progressActionLabel(ProgressAction.viewGuide), '기획 가이드 보기');
      expect(progressActionLabel(ProgressAction.uploadDraft), '초안 올리기');
      expect(progressActionLabel(ProgressAction.reviewDraft), '초안 검토하기');
      expect(progressActionLabel(ProgressAction.submitLink), '게시 링크 제출하기');
      expect(
        progressActionLabel(ProgressAction.viewApprovedDraft),
        '게시 승인한 판본 보기',
      );
      expect(progressActionLabel(ProgressAction.checkViews), '조회 자료 확인하기');
      expect(progressActionLabel(ProgressAction.writeRetro), '회고 남기기');
      expect(progressActionLabel(ProgressAction.editRetro), '회고 고치기');
    });

    test('offers the view evidence action only for a published contract '
        'with a view bonus', () {
      for (final role in [creator, brand]) {
        expect(
          act(
            CollaborationStage.published,
            role,
            viewBonus: true,
            evidenceReady: true,
          ),
          ProgressAction.checkViews,
        );
        // 성과 추가가 꺼져 있다.
        expect(act(CollaborationStage.published, role), isNull);
        // 켜져 있어도 계산이 아직 만들어지지 않았다.
        expect(
          act(CollaborationStage.published, role, viewBonus: true),
          isNull,
        );
        // 계산이 있어도 성과 추가가 꺼진 계약에는 없다.
        expect(
          act(CollaborationStage.published, role, evidenceReady: true),
          isNull,
        );
      }
    });
  });

  group('progress targets', () {
    test('send each action to its screen, the retro to its own screen', () {
      expect(targetOfAction(ProgressAction.planGuide), ProgressTarget.guide);
      expect(targetOfAction(ProgressAction.viewGuide), ProgressTarget.guide);
      for (final a in [
        ProgressAction.uploadDraft,
        ProgressAction.reviewDraft,
        ProgressAction.viewApprovedDraft,
      ]) {
        expect(targetOfAction(a), ProgressTarget.drafts);
      }
      expect(
        targetOfAction(ProgressAction.submitLink),
        ProgressTarget.submitLink,
      );
      expect(
        targetOfAction(ProgressAction.checkViews),
        ProgressTarget.viewReport,
      );
      expect(
        targetOfAction(ProgressAction.writeRetro),
        ProgressTarget.retrospective,
      );
      expect(
        targetOfAction(ProgressAction.editRetro),
        ProgressTarget.retrospective,
      );
    });

    test('opens steps 4 to 6 only when they have a screen', () {
      const creator = CollaborationRole.creator;
      const brand = CollaborationRole.commissioner;
      expect(
        stepTarget(CollaborationStage.contracted, creator, 4),
        ProgressTarget.guide,
      );
      expect(stepTarget(CollaborationStage.contracted, creator, 5), isNull);
      expect(
        stepTarget(CollaborationStage.guided, brand, 5),
        ProgressTarget.drafts,
      );
      expect(
        stepTarget(CollaborationStage.approved, creator, 6),
        ProgressTarget.submitLink,
      );
      expect(stepTarget(CollaborationStage.approved, brand, 6), isNull);
      expect(stepTarget(CollaborationStage.published, creator, 6), isNull);
      // 계약 전에는 어느 줄도 열리지 않는다. 1~3단계 줄도 그렇다.
      expect(stepTarget(CollaborationStage.other, creator, 4), isNull);
      expect(stepTarget(CollaborationStage.approved, creator, 3), isNull);
    });
  });

  test('writes the agreed version line above the title', () {
    expect(
      guideHeaderLine(2, '출근 전 30초, 오늘의 손목 루틴'),
      '합의 버전 2 연결 · 출근 전 30초, 오늘의 손목 루틴',
    );
  });
}
