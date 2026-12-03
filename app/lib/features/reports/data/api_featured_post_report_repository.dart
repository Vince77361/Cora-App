import 'package:cora_api/api.dart' as api;
import 'package:flutter/foundation.dart';

import '../../../core/network/api_error.dart';
import '../domain/featured_post_report_repository.dart';

/// 생성된 API 클라이언트(`cora_api`)로 대표 게시물을 신고한다. 생성된 타입은 이 파일 밖으로 내보내지 않는다.
class ApiFeaturedPostReportRepository implements FeaturedPostReportRepository {
  ApiFeaturedPostReportRepository(api.ApiClient client)
    : _reports = api.FeaturedPostReportsApi(client);

  final api.FeaturedPostReportsApi _reports;

  @override
  Future<void> report(
    String postId,
    ReportReason reason, {
    String? note,
  }) async {
    final detail = (note ?? '').trim();
    try {
      await _reports.reportFeaturedPost(
        postId,
        api.CreateFeaturedPostReportDto(
          reason: _wire(reason),
          note: detail.isEmpty ? null : detail,
        ),
      );
    } catch (error) {
      final parsed = ApiError.from(error);
      // 사용자에게는 보이지 않는다. 종류와 상태 코드만 남긴다(응답 본문과 문구는 남기지 않는다).
      if (kDebugMode) {
        debugPrint(
          '[reports] 실패: 종류=${error.runtimeType} 상태=${parsed.status} 코드=${parsed.code}',
        );
      }
      if (parsed.isConflict) throw const ReportAlreadyFiled();
      if (parsed.isNotFound) throw const ReportTargetMissing();
      throw const ReportFailure();
    }
  }

  static api.FeaturedPostReportReason _wire(ReportReason reason) =>
      switch (reason) {
        ReportReason.copyright => api.FeaturedPostReportReason.COPYRIGHT,
        ReportReason.inappropriateContent =>
          api.FeaturedPostReportReason.INAPPROPRIATE_CONTENT,
        ReportReason.spam => api.FeaturedPostReportReason.SPAM,
        ReportReason.other => api.FeaturedPostReportReason.OTHER,
      };
}
