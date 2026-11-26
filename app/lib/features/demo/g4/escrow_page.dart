import 'package:flutter/material.dart';

import '../../collaboration/domain/collaboration.dart'
    show Delivery, DeliveryStatus;
import '../../collaboration/presentation/collaboration_text.dart';
import '../demo_role.dart';
import '../shared/demo_collab_rules.dart';
import '../shared/demo_delivery.dart';
import '../shared/demo_ui.dart';
import 'g4_style.dart';

/// A7 에스크로 결제·지급 (`NEscrow.dc.html`).
///
/// 캔버스의 "콘텐츠 링크 제출"은 초안 검토(14)로 가지만, 14는 브랜드 계약의 화면이고 가게 오퍼에는 초안 검토가 없다.
/// 크리에이터용 제출 화면은 캔버스에 없으므로, 이 화면에 머물며 제출을 마친 상태(집계 단계)로 바꾼다.
class EscrowPage extends StatefulWidget {
  const EscrowPage({super.key});

  static const _shield =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"></path></svg>';

  /// `방문하고 촬영하기` 아래 글. 11/23 회의(설계 7.2): 예약이 필요한 가게면 실제 앱 A7처럼 예약 안내가 위, 식사권
  /// 안내(캔버스 문구)가 아래다(실제 앱 `collaboration_text.dart`의 `_visitSubtitle`과 같은 순서).
  static String _visit(bool reservation) =>
      [if (reservation) reservationNoticeText, '식사권은 방문 때 보여주세요'].join('\n');

  // [제목, 부제, 상태]
  // A7은 이미 합의·결제가 끝난 협업의 고정된 이야기라 F2·F6에서 고른 날짜가 아니라 합의 납품일
  // (DemoDelivery)을 보인다. 기한 글은 실제 앱의 `dueLabel`로 만들어 캔버스의 "11월 23일까지"와 같다.
  static List<List<String>> _rows(bool reservation) => [
    ['오퍼 수락', '11월 10일', 'done'],
    ['가게 결제 완료', 'Cora가 금액을 보관해요', 'done'],
    ['방문하고 촬영하기', _visit(reservation), 'now'],
    ['콘텐츠 올리고 링크 제출', dueLabel(DemoDelivery.submitDueAt), 'todo'],
    ['7일간 조회수 집계 후 지급', '최대 6만 원', 'todo'],
  ];

  /// 링크를 낸 뒤. 11/23 회의(설계 4.6): 제출 단계 아래 기한 글을 납품 확인 상태 글이 대신한다. 글은 실제 앱 A7의
  /// `deliveryStateLabel`(사장님 확인을 기다려요 · {M월 D일 HH시} 자동 확인)이다.
  static List<List<String>> _submittedRows(bool reservation) => [
    ['오퍼 수락', '11월 10일', 'done'],
    ['가게 결제 완료', 'Cora가 금액을 보관해요', 'done'],
    ['방문하고 촬영하기', _visit(reservation), 'done'],
    [
      '콘텐츠 올리고 링크 제출',
      deliveryStateLabel(
        Delivery(
          status: DeliveryStatus.pending,
          confirmDueAt: DemoDelivery.confirmDueAt,
        ),
      ),
      'done',
    ],
    ['7일간 조회수 집계 후 지급', '최대 6만 원', 'now'],
  ];

  @override
  State<EscrowPage> createState() => _EscrowPageState();
}

class _EscrowPageState extends State<EscrowPage> {
  bool _submitted = false;

  @override
  Widget build(BuildContext context) => ValueListenableBuilder<bool>(
    // A3에서 사장님이 예약 필수를 끄면 방문 단계의 예약 안내가 사라진다.
    valueListenable: demoReservationRequired,
    builder: (context, reservation, _) => _page(context, reservation),
  );

  Widget _page(BuildContext context, bool reservation) {
    final c = G4Colors.of(context);
    final rows = _submitted
        ? EscrowPage._submittedRows(reservation)
        : EscrowPage._rows(reservation);
    return DemoFrame(
      background: c.bg,
      children: [
        Positioned.fill(
          child: SingleChildScrollView(
            padding: const EdgeInsets.only(bottom: 110),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const G4TitleHeader(
                  title: '한그릇 라멘 협업',
                  leading: G4HeaderButton(
                    svg: G4Icons.back,
                    label: '뒤로',
                    size: 24,
                    fallback: 'NOfferInbox.dc.html',
                  ),
                ),
                _Summary(c: c),
                GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: () => demoGo(context, 'NMetrics.dc.html'),
                  child: Container(
                    margin: const EdgeInsets.fromLTRB(16, 10, 16, 0),
                    padding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 12,
                    ),
                    decoration: BoxDecoration(
                      color: c.fill,
                      borderRadius: BorderRadius.circular(18),
                    ),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          '조회 자료와 보상 계산 확인',
                          style: g4Style(14, color: c.text),
                        ),
                        Text('미확인', style: g4Style(14, color: c.sub)),
                      ],
                    ),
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
            child: Row(
              children: [
                Expanded(
                  flex: 10,
                  child: Container(
                    height: 58,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: c.fill,
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: Text(
                      '문의하기',
                      style: g4Style(
                        15,
                        weight: FontWeight.w500,
                        color: c.text,
                      ),
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  flex: 16,
                  child: GestureDetector(
                    behavior: HitTestBehavior.opaque,
                    onTap: () {
                      // 역할 없이 경로로 연 화면 확인에서는 캔버스 링크를 따른다.
                      if (demoRole.value == null) {
                        demoGo(context, 'Review.dc.html');
                      } else {
                        setState(() => _submitted = true);
                      }
                    },
                    child: Container(
                      height: 58,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: _submitted ? c.fill : G4Colors.lime,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        _submitted ? '링크를 제출했어요' : '콘텐츠 링크 제출',
                        style: g4Style(
                          16,
                          weight: FontWeight.w700,
                          color: _submitted ? c.sub : G4Colors.onLime,
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _Summary extends StatelessWidget {
  const _Summary({required this.c});

  final G4Colors c;

  @override
  Widget build(BuildContext context) {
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
              DemoSvg(EscrowPage._shield, color: c.text, size: 16),
              const SizedBox(width: 8),
              Text('Cora가 안전하게 보관 중', style: g4Style(13, color: c.sub)),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            '60,000원',
            style: g4Style(
              40,
              weight: FontWeight.w900,
              color: c.text,
              em: -0.05,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            '+ 식사권 40,000원 · 2인 (방문 때 사용)',
            style: g4Style(14, color: c.sub),
          ),
          const SizedBox(height: 18),
          Container(
            padding: const EdgeInsets.only(top: 16),
            decoration: BoxDecoration(
              border: Border(top: BorderSide(color: c.line)),
            ),
            child: Row(
              children: [
                Expanded(
                  child: EscrowStat(c: c, label: '지금 받을 금액', value: '25,000원'),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: EscrowStat(c: c, label: '조회수', value: '12,500회'),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// 보관 상자 아래의 작은 값 한 칸. S19 사장님 협업 진행도 같은 모양을 쓴다.
class EscrowStat extends StatelessWidget {
  const EscrowStat({
    super.key,
    required this.c,
    required this.label,
    required this.value,
  });

  final G4Colors c;
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: g4Style(12, color: c.sub)),
        const SizedBox(height: 2),
        Text(
          value,
          style: g4Style(18, weight: FontWeight.w500, color: c.text),
        ),
      ],
    );
  }
}

/// 캔버스 A7의 단계 한 줄(`[제목, 부제, done|now|todo]`). S19 사장님 협업 진행도 같은 막대를 쓴다.
class EscrowStepRow extends StatelessWidget {
  const EscrowStepRow({
    super.key,
    required this.c,
    required this.index,
    required this.row,
    required this.last,
  });

  final G4Colors c;
  final int index;
  final List<String> row;

  /// 마지막 단계는 아래 선이 없다.
  final bool last;

  @override
  Widget build(BuildContext context) {
    final done = row[2] == 'done';
    final now = row[2] == 'now';
    final Color dotBg;
    final Color dotFg;
    if (c.dark) {
      dotBg = done
          ? const Color(0xFF2A2D33)
          : now
          ? G4Colors.lime
          : const Color(0xFF1C1E22);
      dotFg = done
          ? const Color(0xFFF2F3F5)
          : now
          ? G4Colors.onLime
          : const Color(0xFFA0A4AD);
    } else {
      dotBg = done
          ? const Color(0xFFE6E8EB)
          : now
          ? G4Colors.lime
          : const Color(0xFFF8F9FA);
      dotFg = done
          ? G4Colors.ink
          : now
          ? G4Colors.onLime
          : const Color(0xFF5C6068);
    }
    final titleColor = done ? c.sub : c.text;
    return ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 56),
      child: IntrinsicHeight(
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Column(
              children: [
                Container(
                  width: 26,
                  height: 26,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: dotBg,
                    shape: BoxShape.circle,
                  ),
                  child: Text(
                    done ? '✓' : '${index + 1}',
                    style: g4Style(12, weight: FontWeight.w500, color: dotFg),
                  ),
                ),
                Expanded(
                  child: Container(
                    width: 2,
                    color: last ? Colors.transparent : c.line,
                  ),
                ),
              ],
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Padding(
                padding: const EdgeInsets.only(top: 2, bottom: 12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      row[0],
                      style: g4Style(
                        15,
                        weight: now ? FontWeight.w700 : FontWeight.w400,
                        color: titleColor,
                      ),
                    ),
                    // 부제가 없는 단계(S19의 결제·방문)는 줄을 그리지 않는다.
                    if (row[1].isNotEmpty) ...[
                      const SizedBox(height: 2),
                      Text(row[1], style: g4Style(13, color: c.sub)),
                    ],
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
