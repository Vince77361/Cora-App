import 'package:cora/features/collaboration/domain/collaboration.dart';
import 'package:cora/features/production/domain/draft_comment.dart';
import 'package:cora/features/production/domain/draft_version.dart';
import 'package:cora/features/production/presentation/production_text.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('formats timecodes and composer hints for each anchor', () {
    expect(timecode(12), '0:12');
    expect(timecode(65), '1:05');
    expect(timecode(0), '0:00');
    expect(timecode(-3), '0:00');
    expect(composerHint(const Anchor.second(1, 12)), '0:12 구간에 댓글 남기기');
    expect(composerHint(const Anchor.cardImage(1, 2)), '2번째 장에 댓글 남기기');
    expect(composerHint(const Anchor.blogBody(1)), '본문 전체에 댓글 남기기');
    expect(composerHint(const Anchor.blogImage(1, 3)), '3번째 사진에 댓글 남기기');
  });

  test('labels pieces and versions', () {
    expect(pieceTabLabel(1), '1편');
    expect(pieceTabLabel(3), '3편');
    expect(versionLabel(2), 'v2');
  });

  test('titles the review by format, version and file code', () {
    expect(reviewTitle(DraftPieceKind.video, 2, 'A12'), '영상 v2 · 파일 #A12 검토');
    expect(
      reviewTitle(DraftPieceKind.images, 2, 'A12'),
      '카드뉴스 v2 · 파일 #A12 검토',
    );
    expect(reviewTitle(DraftPieceKind.blog, 1, 'B07'), '글 v1 · 파일 #B07 검토');
  });

  test('labels the approve button with the version being viewed', () {
    expect(approveLabel(2), '이 판본(v2) 게시 승인');
    expect(approveLabel(3), '이 판본(v3) 게시 승인');
  });

  test('writes the ad status of the other side', () {
    expect(
      DraftTexts.adStatus(CollaborationRole.commissioner, true),
      '브랜드도 확인했어요',
    );
    expect(
      DraftTexts.adStatus(CollaborationRole.commissioner, false),
      '브랜드는 아직 확인 전이에요',
    );
    expect(
      DraftTexts.adStatus(CollaborationRole.creator, false),
      '크리에이터는 아직 확인 전이에요',
    );
    expect(
      DraftTexts.adStatus(CollaborationRole.creator, true),
      '크리에이터도 확인했어요',
    );
  });

  test('writes the approved line with every file code and the stale copy', () {
    expect(DraftTexts.approved(2, ['A12']), '판본 v2 · 파일 #A12의 게시가 승인됐어요.');
    expect(
      DraftTexts.approved(1, ['A12', 'A13']),
      '판본 v1 · 파일 #A12, #A13의 게시가 승인됐어요.',
    );
    expect(
      DraftTexts.staleDescription(3),
      '크리에이터가 판본 v3을 올렸어요. 새 판본을 확인한 뒤 승인해 주세요.',
    );
    expect(DraftTexts.staleOpen(3), '판본 v3 보기');
  });

  test('writes the upload copy', () {
    expect(DraftTexts.uploadButton(2), '초안 v2 올리기');
    expect(DraftTexts.uploadingLabel(42), '올리는 중 42%');
    expect(DraftTexts.uploaded(1), '초안 v1을 올렸어요. 브랜드에게 알렸어요.');
    expect(DraftTexts.bodyRemaining(4985), '남은 글자 4,985자');
    expect(DraftTexts.bodyRemaining(12), '남은 글자 12자');
  });
}
