import '../domain/featured_post_report_repository.dart';

/// 대표 게시물 신고 시트의 문구.
abstract final class ReportTexts {
  // 기획 캔버스·설계(신고 시트)
  static const title = '어떤 문제가 있나요?';
  static const detail = '자세히 (선택)';
  static const submit = '신고하기';
  static const done = '신고를 접수했어요.';
  static const alreadyFiled = '이미 신고한 콘텐츠예요.';

  // [제안] 캔버스 밖: 게시물이 이미 사라졌을 때, 실패했을 때
  static const missing = '대상을 찾을 수 없어요.';
  static const failed = '신고하지 못했어요. 잠시 뒤 다시 시도해 주세요.';

  /// 글자 수 제한(서버 `note` 최대 200자).
  static const detailMax = 200;

  static String reason(ReportReason reason) => switch (reason) {
    ReportReason.copyright => '다른 사람의 콘텐츠예요',
    ReportReason.inappropriateContent => '부적절한 콘텐츠예요',
    ReportReason.spam => '광고·스팸이에요',
    ReportReason.other => '기타',
  };
}
