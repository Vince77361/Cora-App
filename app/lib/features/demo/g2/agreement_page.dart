import 'package:flutter/material.dart';

import '../../../core/ui/cora_secondary_button.dart';
import '../../../core/ui/fine_print_notice.dart';
import '../../offer_terms/presentation/offer_terms_text.dart';
import '../../offer_terms/presentation/pages/review_send_page.dart' as real;
import '../../proposals/presentation/pages/proposal_detail_page.dart';
import '../demo_role.dart';
import '../shared/demo_collab_rules.dart';
import '../shared/demo_delivery.dart';
import '../shared/demo_ui.dart';
import 'g2_palette.dart';

/// 12 조건 합의·변경 기록.
///
/// 캔버스의 12번은 크리에이터와 브랜드의 협업이다. 가게 사장님이 크리에이터의 역제안에 응답하는 길(F3 "응답하기")도
/// 같은 모양을 쓰므로, 사장님 역할로 열면 가게 협업의 판본 2로 채운다(F1·F2·F6·F3 캔버스와 가게 흐름 개정 설계의 값).
///
/// 11/23 회의(설계 3.3·5.3·7.1)로 사장님 판본에는 실제 제안 상세처럼 납품일 칸, `대화하기`(오퍼 방 D3로), 수락 버튼 위
/// 면책 한 줄이 더해진다. `상대가 봤어요` 줄은 보낸 쪽이 상대 답을 기다릴 때만 있는데, 이 화면의 사장님은 답할
/// 차례라 두지 않는다(실제 앱 `seenLine`이 내 차례 제안에는 null이다).
class AgreementPage extends StatelessWidget {
  const AgreementPage({super.key});

  @override
  Widget build(BuildContext context) {
    final p = G2Palette.of(context);
    final store = demoRole.value == DemoRole.store;
    // 브랜드로 열면 같은 판본 2를 브랜드 쪽에서 본다: 크리에이터가 고쳐 보냈고 브랜드가 응답할 차례다.
    final brand = demoRole.value == DemoRole.brand;
    final chipBg = p.dark
        ? const Color.fromRGBO(255, 255, 255, 0.06)
        : const Color.fromRGBO(255, 255, 255, 0.7);

    Widget changed(String k, String v, String old) => Container(
      constraints: const BoxConstraints(minHeight: 76),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: p.card,
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(k, style: g2Text(12, color: p.text)),
          const SizedBox(height: 4),
          Text(
            v,
            style: g2Text(
              18,
              color: p.text,
              weight: FontWeight.w700,
              spacingEm: -0.02,
            ),
          ),
          const SizedBox(height: 2),
          Text.rich(
            TextSpan(
              children: [
                TextSpan(
                  text: old,
                  style: const TextStyle(
                    decoration: TextDecoration.lineThrough,
                  ),
                ),
                const TextSpan(text: '에서 변경'),
              ],
            ),
            style: g2Text(12, color: p.text),
          ),
        ],
      ),
    );

    Widget plain(String k, String v) => Container(
      constraints: const BoxConstraints(minHeight: 76),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: p.card,
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(k, style: g2Text(12, color: p.sub)),
          const SizedBox(height: 4),
          Text(
            v,
            style: g2Text(16, color: p.text, weight: FontWeight.w500),
          ),
        ],
      ),
    );

    Widget grid(List<Widget> cells) {
      final rows = <Widget>[];
      for (var i = 0; i < cells.length; i += 2) {
        rows.add(
          IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Expanded(child: cells[i]),
                const SizedBox(width: 8),
                Expanded(
                  child: i + 1 < cells.length
                      ? cells[i + 1]
                      : const SizedBox.shrink(),
                ),
              ],
            ),
          ),
        );
        if (i + 2 < cells.length) rows.add(const SizedBox(height: 8));
      }
      return Column(children: rows);
    }

    // 합의 상태 칸: 확인한 쪽은 라임 체크, 기다리는 쪽은 빈 동그라미.
    Widget statusChip(String label, bool done) => Container(
      height: 40,
      padding: const EdgeInsets.symmetric(horizontal: 12),
      decoration: BoxDecoration(
        color: chipBg,
        borderRadius: BorderRadius.circular(10),
      ),
      child: Row(
        children: [
          Container(
            width: 20,
            height: 20,
            decoration: BoxDecoration(
              color: done ? G2Palette.lime : p.line,
              shape: BoxShape.circle,
            ),
            child: done
                ? const Center(
                    child: DemoSvg(
                      G2Icons.check,
                      color: G2Palette.onLime,
                      size: 12,
                    ),
                  )
                : null,
          ),
          const SizedBox(width: 8),
          Flexible(
            child: Text(
              label,
              overflow: TextOverflow.ellipsis,
              style: done
                  ? g2Text(14, color: p.text, weight: FontWeight.w500)
                  : g2Text(14, color: p.sub),
            ),
          ),
        ],
      ),
    );

    return DemoFrame(
      background: p.bg,
      children: [
        Positioned.fill(
          child: SingleChildScrollView(
            // 사장님 판본은 아래 버튼 묶음에 면책 줄(세 줄 안팎)이 더해져 그만큼 더 띄운다.
            padding: EdgeInsets.only(bottom: store ? 200 : 128),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                SizedBox(
                  height: 60,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 8),
                    child: Row(
                      children: [
                        GestureDetector(
                          behavior: HitTestBehavior.opaque,
                          onTap: () =>
                              demoBack(context, fallback: 'Chat.dc.html'),
                          child: SizedBox(
                            width: 44,
                            height: 44,
                            child: Center(
                              child: DemoSvg(
                                G2Icons.back,
                                color: p.text,
                                size: 24,
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(width: 4),
                        Text(
                          '조건 합의',
                          style: g2Text(
                            17,
                            color: p.text,
                            weight: FontWeight.w700,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                // 합의 상태
                Container(
                  margin: const EdgeInsets.fromLTRB(16, 4, 16, 0),
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: p.card,
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: Column(
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        crossAxisAlignment: CrossAxisAlignment.baseline,
                        textBaseline: TextBaseline.alphabetic,
                        children: [
                          Text(
                            '버전 2',
                            style: g2Text(
                              20,
                              color: p.text,
                              weight: FontWeight.w900,
                              spacingEm: -0.03,
                            ),
                          ),
                          Text(
                            store || brand ? '내가 응답할 차례' : '브랜드 확인 대기 중',
                            style: g2Text(
                              14,
                              color: p.sub,
                              weight: FontWeight.w500,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(
                            child: store || brand
                                ? statusChip('나 · 대기', false)
                                : statusChip('나 · 확인함', true),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: store
                                ? statusChip('상대 · 확인함', true)
                                : brand
                                ? statusChip('크리에이터 · 확인함', true)
                                : statusChip('브랜드 · 대기', false),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                // 실제 제안 상세처럼 머리 바로 아래 스크롤 영역에 `대화하기`가 있다. 이 제안의 오퍼 방(D3)을 연다.
                if (store)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
                    // 실제 제안 상세와 같은 버튼(옅은 바탕, 높이 52)이다.
                    child: CoraSecondaryButton(
                      label: ProposalDetailPage.chatLabel,
                      tone: CoraSecondaryTone.subtle,
                      buttonHeight: 52,
                      onPressed: () => demoGo(context, 'NChatThread.dc.html'),
                    ),
                  ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 22, 20, 0),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Container(
                        margin: const EdgeInsets.only(bottom: 10),
                        padding: const EdgeInsets.symmetric(
                          horizontal: 14,
                          vertical: 10,
                        ),
                        decoration: BoxDecoration(
                          color: p.card,
                          borderRadius: BorderRadius.circular(14),
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text('최대 현금 부담', style: g2Text(13, color: p.sub)),
                            Text(
                              store
                                  ? '60,000원 → 30,000원'
                                  : '300,000원 → 350,000원',
                              style: g2Text(
                                13,
                                color: p.text,
                                weight: FontWeight.w700,
                              ),
                            ),
                          ],
                        ),
                      ),
                      Text(
                        store ? '역제안한 조건' : '대화에서 정한 조건',
                        style: g2Text(
                          22,
                          color: p.text,
                          weight: FontWeight.w900,
                          spacingEm: -0.03,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        '초록색은 이번 버전에서 바뀐 조건이에요.',
                        style: g2Text(13, color: p.sub),
                      ),
                    ],
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 14, 16, 0),
                  child: grid(
                    store
                        ? [
                            changed('결과물', '카드뉴스 1편', '릴스 1편 · 30초 안팎'),
                            changed('고정 현금', '30,000원', '없음'),
                            changed('조회수 수당', '없음', '1,000회당 2,000원'),
                            plain('제공 혜택', '식사권 40,000원 · 2인'),
                            plain('사용권', '가게 계정 재게시 3개월'),
                            // 납품일(설계 3.3): 실제 제안 상세처럼 사용권 바로 다음 칸이다. 가게의 기본 조건(판본 1)은
                            // 날짜 없이 `결제 후 14일 안`이었고, 하루 한 컵이 판본 2에서 합의 납품일을 정해 바뀐 칸이다.
                            // 글은 실제 앱의 `deliveryDateLabel`이다.
                            changed(
                              real.ReviewSendPage.deliveryLabel,
                              deliveryDateLabel(DemoDelivery.agreedDate),
                              deliveryDateLabel(null),
                            ),
                            plain('시리즈', '동네 점심 지도'),
                            plain('표현 원칙', '#얼굴출연없음'),
                          ]
                        : [
                            changed('제작비', '350,000원', '300,000원'),
                            changed('제작 시작', '11월 23일', '11월 16일'),
                            plain('제작물', '일상형 릴스 1편'),
                            plain('제품 제공', '포함'),
                            plain('수정 범위', '기획안 기준 1회'),
                            plain('활용 권한', '브랜드 계정 재게시만'),
                            plain('지급 조건', '게시 후 7일 이내'),
                            plain('광고 표시', '영상·게시물에 명확히'),
                          ],
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 20, 20, 0),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '변경 기록',
                        style: g2Text(
                          14,
                          color: p.sub,
                          weight: FontWeight.w500,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          SizedBox(
                            width: 46,
                            child: Text(
                              '버전 1',
                              style: g2Text(14, color: p.sub),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Text(
                            store
                                ? '가게의 기본 조건'
                                : brand
                                ? '내 최초 제안'
                                : '브랜드의 최초 제안',
                            style: g2Text(14, color: p.sub),
                          ),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Row(
                        children: [
                          SizedBox(
                            width: 46,
                            child: Text(
                              '버전 2',
                              style: g2Text(
                                14,
                                color: p.text,
                                weight: FontWeight.w500,
                              ),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Text(
                            store
                                ? '하루 한 컵의 역제안'
                                : brand
                                ? '서윤의 작은 취향이 제작비·일정 수정 제안'
                                : '내가 제작비·일정 수정 제안',
                            style: g2Text(14, color: p.text),
                          ),
                        ],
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
          child: Container(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
            decoration: BoxDecoration(
              color: p.bg,
              boxShadow: [
                BoxShadow(
                  color: p.dark
                      ? const Color.fromRGBO(0, 0, 0, 0.45)
                      : const Color.fromRGBO(23, 24, 28, 0.06),
                  offset: const Offset(0, -8),
                  blurRadius: 24,
                ),
              ],
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                // 협업 면책 한 줄(설계 7.1): 실제 제안 상세처럼 수락할 차례의 수락 버튼 묶음 맨 위에 둔다.
                // 문구가 가게 협업 이야기라 사장님 판본에만 있다.
                if (store)
                  const Padding(
                    padding: EdgeInsets.only(bottom: 8),
                    child: FinePrintNotice(
                      DemoCollabRules.disclaimer,
                      textAlign: TextAlign.center,
                    ),
                  ),
                Row(
                  children: [
                    Expanded(
                      flex: store ? 12 : 10,
                      child: GestureDetector(
                        behavior: HitTestBehavior.opaque,
                        // 가게는 판본을 고쳐 다시 보낸다(F3 상세의 "고쳐서 다시 보내기" → F1).
                        onTap: () => demoGo(
                          context,
                          store ? 'NBudget.dc.html' : 'Terms.dc.html',
                        ),
                        child: Container(
                          height: 52,
                          alignment: Alignment.center,
                          decoration: BoxDecoration(
                            color: p.card,
                            borderRadius: BorderRadius.circular(999),
                          ),
                          child: Text(
                            store ? '고쳐서 다시 보내기' : '수정 제안',
                            style: g2Text(
                              15,
                              color: p.text,
                              weight: FontWeight.w500,
                            ),
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      flex: store ? 12 : 14,
                      child: GestureDetector(
                        behavior: HitTestBehavior.opaque,
                        // 가게 오퍼는 최신 판본을 수락하면 합의가 되고 결제(A8)로 간다. 계약서 화면은 브랜드 계약의 것이다.
                        onTap: () => demoGo(
                          context,
                          store ? 'NPay.dc.html' : 'NContract.dc.html',
                        ),
                        child: Container(
                          height: 52,
                          alignment: Alignment.center,
                          decoration: BoxDecoration(
                            color: G2Palette.lime,
                            borderRadius: BorderRadius.circular(999),
                          ),
                          child: Text(
                            store ? '이 판본 수락' : '계약서 미리 보기',
                            style: g2Text(
                              15,
                              color: G2Palette.onLime,
                              weight: FontWeight.w700,
                            ),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Text(
                  store
                      ? '버전 1에 했던 수락은 버전 2에 적용되지 않아요. 수락하면 그때 결제해요.'
                      : '버전 1에 했던 수락은 버전 2에 적용되지 않아요. 합의 기록과 최종 계약 체결은 별도예요.',
                  textAlign: TextAlign.center,
                  style: g2Text(12, color: p.sub),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
