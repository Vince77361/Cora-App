import 'package:flutter_riverpod/flutter_riverpod.dart';

/// 대표 게시물을 신고하는 사유. 문구는 앱이 가진다(서버는 문구를 내려 주지 않는다).
enum ReportReason { copyright, inappropriateContent, spam, other }

/// 대표 게시물(릴스 칸, B5 게시물)을 신고하는 포트.
abstract class FeaturedPostReportRepository {
  /// 신고를 접수한다. 이미 신고했으면 [ReportAlreadyFiled], 게시물이 없어졌거나 숨겨졌으면 [ReportTargetMissing],
  /// 그 밖의 실패는 [ReportFailure]를 던진다.
  Future<void> report(String postId, ReportReason reason, {String? note});
}

/// 같은 광고주가 같은 게시물을 이미 신고했다(409).
class ReportAlreadyFiled implements Exception {
  const ReportAlreadyFiled();

  @override
  String toString() => 'ReportAlreadyFiled';
}

/// 게시물이 없어졌거나 숨겨졌거나 볼 수 없는 크리에이터의 것이다(404).
class ReportTargetMissing implements Exception {
  const ReportTargetMissing();

  @override
  String toString() => 'ReportTargetMissing';
}

/// 서버와 주고받지 못했다. 서버 응답의 문구는 담지 않는다.
class ReportFailure implements Exception {
  const ReportFailure();

  @override
  String toString() => 'ReportFailure';
}

/// 기본값은 일부러 던진다. main.dart가 API 구현으로, 테스트가 가짜로 바꿔 끼운다.
final featuredPostReportRepositoryProvider =
    Provider<FeaturedPostReportRepository>(
      (ref) => throw UnimplementedError(
        'featuredPostReportRepositoryProvider must be overridden',
      ),
    );
