import 'dart:async';

import 'package:cora/features/reports/domain/featured_post_report_repository.dart';

/// 손으로 쓴 가짜 대표 게시물 신고 저장소. 받은 신고를 기록하고, [outcomes]를 하나씩 소비한다(다 쓰면 마지막 것을
/// 되풀이). 던질 [Exception]이 아니면 성공이다.
class FakeFeaturedPostReportRepository implements FeaturedPostReportRepository {
  FakeFeaturedPostReportRepository([this.outcomes = const [null]]);

  final List<Object?> outcomes;

  /// 접수 요청의 기록. 요청이 끝나기 전에 남긴다.
  final reports = <({String postId, ReportReason reason, String? note})>[];

  /// 설정하면 이것이 끝날 때까지 답하지 않는다(요청 중 상태를 보려고).
  Completer<void>? gate;

  @override
  Future<void> report(
    String postId,
    ReportReason reason, {
    String? note,
  }) async {
    reports.add((postId: postId, reason: reason, note: note));
    final wait = gate;
    if (wait != null) await wait.future;
    final index = reports.length - 1;
    final outcome =
        outcomes[index < outcomes.length ? index : outcomes.length - 1];
    if (outcome is Exception) throw outcome;
  }
}
