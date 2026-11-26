import 'package:flutter/material.dart' hide StepState;

import '../../../core/text/count_and_date_labels.dart';
import '../../collaboration/domain/collaboration.dart';
import '../../collaboration/presentation/collaboration_text.dart';
import '../../collaboration/presentation/pages/store_collaboration_page.dart';
import '../../collaboration/presentation/store_collaboration_text.dart';
import '../../collaboration/presentation/widgets/delivery_box.dart';
import '../../collaboration/presentation/widgets/delivery_dispute_sheet.dart';
import '../../offer_terms/domain/offer_terms.dart';
import '../../offer_terms/presentation/offer_terms_text.dart';
import '../shared/demo_delivery.dart';
import '../shared/demo_ui.dart';
import 'escrow_page.dart';
import 'g4_style.dart';

/// S19 사장님 협업 진행 (시연 전용 화면, 캔버스 파일 없음).
///
/// 11/23 회의 (가) 설계 4.6의 사장님 화면이다. 실제 앱 `StoreCollaborationPage`의 구성(보관 상자 → 납품 확인 상자
/// → 단계 다섯 칸 → 문의하기)을 A7(`NEscrow`)과 같은 시연 모양으로 옮기고, 문구는 실제 앱의 상수·함수를 그대로 쓴다.
/// 납품 확인 상자와 `문제가 있어요` 시트는 실제 앱 위젯(`DeliveryBox`, `DeliveryDisputeSheet`)이다.
///
/// 서버가 없으므로 확인·이의는 바로 성공한 것으로 보고 화면 상태만 바꾼다:
/// 확인 대기(PENDING) → `납품 확인` → 확인됨(CONFIRMED), `문제가 있어요` → 운영 확인 중(DISPUTED, 협업 HALTED).
class StoreCollabPage extends StatefulWidget {
  const StoreCollabPage({super.key});

  static const _shield =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"></path></svg>';

  @override
  State<StoreCollabPage> createState() => _StoreCollabPageState();
}

class _StoreCollabPageState extends State<StoreCollabPage> {
  DeliveryStatus _status = DeliveryStatus.pending;

  /// 시연 속 협업: 한그릇 라멘이 하루 한 컵에게 보낸 오퍼(A6·A7과 같은 조건). 링크를 낸 뒤 집계 중이다.
  /// 실제 앱의 문구 함수가 그대로 읽도록 도메인 모델로 만든다.
  Collaboration get _collaboration => Collaboration(
    id: 'demo-store-collab',
    role: CollaborationRole.commissioner,
    stage: _status == DeliveryStatus.disputed
        ? CollaborationStage.halted
        : CollaborationStage.counting,
    counterpartName: DemoDelivery.creatorName,
    terms: OfferTerms(
      format: ContentFormat.reels,
      reward: const Reward(
        voucher: Voucher(name: '식사권', value: 40000, people: 2),
        viewPay: ViewPay(ratePerThousand: 2000, cap: 60000),
      ),
      deliveryDueDate: DemoDelivery.agreedDate,
    ),
    escrowAmount: 60000,
    steps: [
      // 오퍼 수락 11월 10일(한국 시간 정오).
      CollaborationStep(
        key: StepKey.accepted,
        state: StepState.done,
        at: DateTime.utc(2026, 11, 10, 3),
      ),
      const CollaborationStep(key: StepKey.paid, state: StepState.done),
      const CollaborationStep(key: StepKey.visit, state: StepState.done),
      CollaborationStep(
        key: StepKey.submit,
        state: StepState.done,
        at: DemoDelivery.submittedAt,
      ),
      const CollaborationStep(key: StepKey.settle, state: StepState.now),
    ],
    // A7과 같은 숫자: 12,500회 × 1,000회당 2,000원 = 25,000원 지급 예상, 남는 35,000원 환급 예상.
    currentViews: 12500,
    expectedRefund: 35000,
    submitDueAt: DemoDelivery.submitDueAt,
    submittedUrl: DemoDelivery.postUrl,
    delivery: Delivery(
      status: _status,
      confirmDueAt: DemoDelivery.confirmDueAt,
      confirmedBy: _status == DeliveryStatus.confirmed
          ? DeliveryConfirmedBy.commissioner
          : null,
    ),
  );

  /// `문제가 있어요` 시트. 시연에서는 보내면 바로 성공한다(실제 앱은 서버가 협업을 멈춘다).
  Future<void> _openDisputeSheet() => showDeliveryDisputeSheet(
    context,
    onSubmit: (reason, note) async {
      if (mounted) setState(() => _status = DeliveryStatus.disputed);
      return null;
    },
  );

  @override
  Widget build(BuildContext context) {
    final c = G4Colors.of(context);
    final co = _collaboration;
    final pending = _status == DeliveryStatus.pending;
    final rows = [
      for (final step in co.steps)
        [
          storeStepTitle(step.key),
          storeStepSubtitle(co, step.key) ?? '',
          step.state.name,
        ],
    ];
    return DemoFrame(
      background: c.bg,
      children: [
        Positioned.fill(
          child: SingleChildScrollView(
            padding: const EdgeInsets.only(bottom: 110),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                G4TitleHeader(
                  title: StoreCollaborationPage.title(co.counterpartName),
                  leading: const G4HeaderButton(
                    svg: G4Icons.back,
                    label: '뒤로',
                    size: 24,
                    fallback: 'NStoreHome.dc.html',
                  ),
                ),
                _HeldBox(c: c, collaboration: co),
                // 사장님이 해야 할 일이라 단계 목록 위에 둔다(실제 앱과 같은 자리).
                if (pending)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
                    child: DeliveryBox(
                      url: DemoDelivery.postUrl,
                      confirmDueAt: DemoDelivery.confirmDueAt,
                      busy: false,
                      // 시연이라 링크를 열지 않는다.
                      onOpenLink: () {},
                      onDispute: _openDisputeSheet,
                      onConfirm: () =>
                          setState(() => _status = DeliveryStatus.confirmed),
                    ),
                  ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 16, 20, 0),
                  child: Column(
                    children: [
                      for (var i = 0; i < rows.length; i++)
                        EscrowStepRow(
                          c: c,
                          index: i,
                          row: rows[i],
                          last: i == rows.length - 1,
                        ),
                    ],
                  ),
                ),
                // 확인 상자가 없으면 올라온 콘텐츠로 가는 단추를 따로 둔다(실제 앱과 같다). 시연이라 열지 않는다.
                if (!pending)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
                    child: _Pill(
                      c: c,
                      label: StoreCollaborationPage.viewContent,
                    ),
                  ),
              ],
            ),
          ),
        ),
        Positioned(
          left: 0,
          right: 0,
          bottom: 0,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 32),
            child: _Pill(c: c, label: StoreCollaborationPage.inquiry),
          ),
        ),
      ],
    );
  }
}

/// A7의 `문의하기`와 같은 회색 알약. 시연에서는 누를 곳이 없다.
class _Pill extends StatelessWidget {
  const _Pill({required this.c, required this.label});

  final G4Colors c;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      height: 58,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: c.fill,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        label,
        style: g4Style(15, weight: FontWeight.w500, color: c.text),
      ),
    );
  }
}

/// 보관 상자: A7 요약 상자와 같은 모양에 실제 앱 사장님 화면의 문구(보관 중인 금액, 현재 조회수, 예상 환급액).
class _HeldBox extends StatelessWidget {
  const _HeldBox({required this.c, required this.collaboration});

  final G4Colors c;
  final Collaboration collaboration;

  @override
  Widget build(BuildContext context) {
    final co = collaboration;
    final voucher = co.offerTerms.reward.voucher;
    return Container(
      margin: const EdgeInsets.fromLTRB(16, 8, 16, 0),
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 22),
      decoration: BoxDecoration(
        color: c.fill,
        borderRadius: BorderRadius.circular(28),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              DemoSvg(StoreCollabPage._shield, color: c.text, size: 16),
              const SizedBox(width: 8),
              Text(
                StoreCollaborationPage.held,
                style: g4Style(13, color: c.sub),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            wonExact(co.escrowAmount),
            style: g4Style(
              40,
              weight: FontWeight.w900,
              color: c.text,
              em: -0.05,
            ),
          ),
          if (voucher != null) ...[
            const SizedBox(height: 4),
            Text(heldVoucherNote(voucher), style: g4Style(14, color: c.sub)),
          ],
          const SizedBox(height: 18),
          Container(
            padding: const EdgeInsets.only(top: 16),
            decoration: BoxDecoration(
              border: Border(top: BorderSide(color: c.line)),
            ),
            child: Row(
              children: [
                Expanded(
                  child: EscrowStat(
                    c: c,
                    label: StoreCollaborationPage.viewsLabel,
                    value: '${withCommas(co.currentViews ?? 0)}회',
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: EscrowStat(
                    c: c,
                    label: StoreCollaborationPage.refundLabel,
                    value: wonExact(co.expectedRefund ?? 0),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
