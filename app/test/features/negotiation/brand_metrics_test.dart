import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/features/collaboration/domain/collaboration.dart';
import 'package:cora/features/view_report/domain/view_report.dart';
import 'package:cora/features/view_report/domain/view_report_repository.dart';
import 'package:cora/features/view_report/presentation/pages/view_report_page.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import '../collaboration/fake_collaboration_repository.dart';
import '../store_browse/creator_app_harness.dart';
import '../view_report/fake_view_report_repository.dart';
import 'brand_collaboration_harness.dart';

/// 브랜드 계약의 F4(NMetrics 데이터): 제작비 300,000원 + 조회수 수당(1,000회당 2,000원, 상한 60,000원), 측정
/// 14일. 한국 시간으로 11월 4일 정오부터 14일이다.
ViewReport _brandReport({
  bool canConfirm = true,
  ViewReportStatus status = ViewReportStatus.unconfirmed,
}) => ViewReport(
  brandContract: true,
  status: status,
  views: 12500,
  postUrl: 'https://www.instagram.com/reel/abc/',
  periodStart: DateTime.utc(2026, 11, 4, 3),
  periodEnd: DateTime.utc(2026, 11, 18, 3),
  source: ViewReportSource.connectedAccount,
  calc: const ViewReportCalc(
    ratePerThousand: 2000,
    cap: 60000,
    capApplied: false,
    fixedCash: 300000,
    viewPay: 25000,
    refund: 35000,
    payout: 325000,
  ),
  confirmDueAt: DateTime.utc(2026, 11, 20, 3),
  canConfirm: canConfirm,
  canDispute: true,
);

/// 협업을 읽으면 기록한다. F4는 응답의 종류로 문구를 고르므로 읽지 않아야 한다.
class _CountingCollaborations extends FakeCollaborationRepository {
  final fetched = <String>[];

  @override
  Future<Collaboration> fetch(String id) {
    fetched.add(id);
    return super.fetch(id);
  }
}

void main() {
  setUpAll(loadAppFonts);

  testWidgets(
    'the creator of a brand contract sees the brand wording from the response '
    'and can only dispute',
    (tester) async {
      // 서버는 크리에이터에게 canConfirm을 주지 않지만, 참으로 와도 버튼을 두지 않는다. 문구는 응답의 kind에서
      // 오므로 협업 저장소에는 이 협업이 없어도(읽지 않으므로) 된다.
      final collaborations = _CountingCollaborations();
      await pumpCreatorApp(
        tester,
        collaborations: collaborations,
        overrides: [
          viewReportRepositoryProvider.overrideWithValue(
            FakeViewReportRepository(report: _brandReport()),
          ),
        ],
      );
      routerOf(tester).push(AppRoutes.creatorViewReport(brandCollabId));
      await tester.pumpAndSettle();

      expect(find.byType(ViewReportPage), findsOneWidget);
      expect(find.text('브랜드에 환불'), findsOneWidget);
      expect(find.text('제작비'), findsOneWidget);
      expect(find.text('자료 확인했어요'), findsNothing);
      expect(find.text('이의 제기'), findsOneWidget);
      expect(collaborations.fetched, isEmpty);
    },
  );

  testWidgets('the creator of a brand contract can still upload a capture', (
    tester,
  ) async {
    final counting = ViewReport(
      brandContract: true,
      status: ViewReportStatus.counting,
      views: null,
      postUrl: 'https://www.instagram.com/reel/abc/',
      periodStart: DateTime.utc(2026, 11, 4, 3),
      periodEnd: DateTime.utc(2026, 11, 18, 3),
      source: ViewReportSource.connectedAccount,
      canDispute: true,
      canUploadEvidence: true,
    );
    await pumpCreatorApp(
      tester,
      collaborations: _CountingCollaborations(),
      overrides: [
        viewReportRepositoryProvider.overrideWithValue(
          FakeViewReportRepository(report: counting),
        ),
      ],
    );
    routerOf(tester).push(AppRoutes.creatorViewReport(brandCollabId));
    await tester.pumpAndSettle();

    expect(find.text('캡처 올리기'), findsOneWidget);
    expect(find.text('이의 제기'), findsOneWidget);
    expect(find.text('자료 확인했어요'), findsNothing);
  });

  testWidgets('the creator of a store offer keeps the store wording and makes '
      'no collaboration read', (tester) async {
    final collaborations = _CountingCollaborations();
    await pumpCreatorApp(
      tester,
      collaborations: collaborations,
      overrides: [
        viewReportRepositoryProvider.overrideWithValue(
          FakeViewReportRepository(
            report: sampleReport(
              calc: const ViewReportCalc(
                ratePerThousand: 2000,
                cap: 60000,
                capApplied: false,
                fixedCash: 30000,
                viewPay: 25000,
                refund: 35000,
                payout: 55000,
              ),
              canConfirm: false,
            ),
          ),
        ),
      ],
    );
    routerOf(tester).push(AppRoutes.creatorViewReport(brandCollabId));
    await tester.pumpAndSettle();

    expect(find.text('사장님께 환불'), findsOneWidget);
    expect(find.text('고정 현금'), findsOneWidget);
    expect(find.text('브랜드에 환불'), findsNothing);
    expect(find.text('제작비'), findsNothing);
    expect(collaborations.fetched, isEmpty);
  });
}
