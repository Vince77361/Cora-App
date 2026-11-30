import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../chat/presentation/chat_text.dart';
import '../demo_role.dart';
import '../shared/demo_discovery_profile.dart';
import '../shared/demo_ui.dart';
import 'chat_thread_page.dart';
import 'g2_palette.dart';

/// 11 다이렉트 대화: 메시지 요청을 받고 수락·거절을 고른다.
class ChatPage extends StatelessWidget {
  const ChatPage({super.key});

  static const _white = Color(0xFFFFFFFF);

  /// 대화 목록 줄의 단계 꼬리. 제안 단계 오퍼 방에 서버가 주는 값(`api/src/collab/conversations/conversations.service.ts`의
  /// `PROPOSING_LABEL`)을 그대로 옮겼다. 실제 앱의 목록 줄은 이 값을 이름 옆에 붙인다.
  static const proposingLabel = '제안 중';

  /// 마지막 메시지가 콘텐츠 카드일 때의 줄 미리보기(같은 파일의 `CARD_PREVIEW`). 오퍼 방의 마지막 메시지는
  /// 크리에이터가 보낸 콘텐츠 카드다.
  static const cardPreview = '콘텐츠 카드를 보냈어요.';

  static const _lockIcon =
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="11" width="14" height="10" rx="2"></rect><path d="M8 11V8a4 4 0 0 1 8 0v3"></path></svg>';

  @override
  Widget build(BuildContext context) {
    final p = G2Palette.of(context);
    // 사장님에게 메시지를 요청하는 쪽은 크리에이터다. 문구는 D2·G2·F6 캔버스의 값을 쓴다.
    final store = demoRole.value == DemoRole.store;
    // 11/23 회의: 크리에이터에게는 가게 오퍼로 열린 대화(한그릇 라멘)도 있다. 메시지 요청 아래에 그 방 한 줄을 둔다.
    final creator = demoRole.value == DemoRole.creator;
    return DemoFrame(
      background: p.bg,
      children: [
        Positioned.fill(
          child: SingleChildScrollView(
            padding: const EdgeInsets.only(bottom: 112),
            child: Stack(
              children: [
                // 위쪽 사진
                SizedBox(
                  height: 330,
                  width: double.infinity,
                  child: Container(
                    color: store
                        ? const Color(0xFFF3E3D3)
                        : G2Palette.photoGreen,
                    child: Stack(
                      children: [
                        Positioned.fill(
                          child: store
                              ? const DemoPhoto(DemoImages.onecup, x: 50, y: 30)
                              // [제안] 광고주 통합(2026-11-29) 소유자 결정: 데모의 브랜드 예시를 가게 예시로 바꿈.
                              // 크리에이터에게 메시지를 요청한 쪽은 가게 모퉁이 카페다(사진도 그 가게 것).
                              : DemoPhoto(DemoStores.cafe.asset, x: 50, y: 30),
                        ),
                        const Positioned(
                          left: 0,
                          right: 0,
                          bottom: 0,
                          height: 200,
                          child: DecoratedBox(
                            decoration: BoxDecoration(
                              gradient: LinearGradient(
                                begin: Alignment.topCenter,
                                end: Alignment.bottomCenter,
                                colors: [
                                  Color.fromRGBO(15, 16, 18, 0),
                                  Color.fromRGBO(15, 16, 18, 0.7),
                                ],
                              ),
                            ),
                          ),
                        ),
                        Positioned(
                          left: 8,
                          top: 12,
                          child: GestureDetector(
                            behavior: HitTestBehavior.opaque,
                            onTap: () =>
                                demoBack(context, fallback: 'Proposal.dc.html'),
                            child: const SizedBox(
                              width: 44,
                              height: 44,
                              child: Center(
                                child: DemoSvg(
                                  G2Icons.back,
                                  color: _white,
                                  size: 24,
                                ),
                              ),
                            ),
                          ),
                        ),
                        Positioned(
                          left: 24,
                          right: 24,
                          bottom: 44,
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(
                                '메시지 요청',
                                style: g2Text(
                                  13,
                                  color: const Color.fromRGBO(
                                    255,
                                    255,
                                    255,
                                    0.85,
                                  ),
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                // [제안] 광고주 통합(2026-11-29) 소유자 결정: 데모의 브랜드 예시를 가게 예시로 바꿈.
                                store ? '하루 한 컵' : DemoStores.cafe.name,
                                style: g2Text(
                                  28,
                                  color: _white,
                                  weight: FontWeight.w900,
                                  spacingEm: -0.04,
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                store
                                    ? '리빙 릴스 · 팔로워 640명'
                                    // [제안] 광고주 통합(2026-11-29) 소유자 결정: 데모의 브랜드 예시를 가게 예시로 바꿈.
                                    : DemoStores.cafe.place,
                                style: g2Text(
                                  14,
                                  color: const Color.fromRGBO(
                                    255,
                                    255,
                                    255,
                                    0.85,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                // 흰 판
                Padding(
                  padding: const EdgeInsets.only(top: 306),
                  child: Container(
                    width: double.infinity,
                    padding: const EdgeInsets.fromLTRB(24, 28, 24, 0),
                    decoration: BoxDecoration(
                      color: p.bg,
                      borderRadius: const BorderRadius.vertical(
                        top: Radius.circular(24),
                      ),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          store
                              ? '“김 오르는 첫 숟가락을 슬로모션으로 찍을게요.”'
                              // [제안] 광고주 통합(2026-11-29) 소유자 결정: 데모의 브랜드 예시를 가게 예시로 바꿈.
                              : '“안녕하세요! 창가 자리에서 라테 내리는 장면을 담아 주실 수 있을까요?”',
                          style: g2Text(
                            22,
                            color: p.text,
                            weight: FontWeight.w500,
                            spacingEm: -0.03,
                            height: 1.5,
                          ),
                        ),
                        const SizedBox(height: 10),
                        Text('오늘 오후 2:14', style: g2Text(13, color: p.sub)),
                        const SizedBox(height: 28),
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(child: _cell(p, '제작물', '릴스 1편')),
                            const SizedBox(width: 8),
                            Expanded(
                              child: store
                                  ? _cell(p, '희망 보상', '식사권 + 3만 원')
                                  // [제안] 광고주 통합(2026-11-29) 소유자 결정: 데모의 브랜드 예시를 가게 예시로 바꿈.
                                  : _cell(p, '보상', DemoStores.cafe.cardReward),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: store
                                  ? _cell(p, '촬영', '오후 3–5시')
                                  // [제안] 광고주 통합(2026-11-29) 소유자 결정: 데모의 브랜드 예시를 가게 예시로 바꿈.
                                  : _cell(p, '촬영', '오후 2–4시'),
                            ),
                          ],
                        ),
                        const SizedBox(height: 24),
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Padding(
                              padding: const EdgeInsets.only(top: 3),
                              child: DemoSvg(_lockIcon, color: p.sub, size: 18),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                '대화를 열어도 조건을 수락한 게 아니에요. 위 숫자는 협의 중인 제안이에요. 대화를 열기 전에는 내 연락처가 공개되지 않아요. 수락 후에도 대화 관리에서 차단하거나 신고할 수 있어요.',
                                style: g2Text(14, color: p.sub, height: 1.6),
                              ),
                            ),
                          ],
                        ),
                        if (creator) ...[
                          const SizedBox(height: 28),
                          Text(
                            ChatTexts.listTitle,
                            style: g2Text(
                              14,
                              color: p.sub,
                              weight: FontWeight.w500,
                            ),
                          ),
                          const SizedBox(height: 8),
                          _offerRoomRow(context, p),
                        ],
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
        // 아래 고정 버튼
        Positioned(
          left: 0,
          right: 0,
          bottom: 0,
          child: Container(
            color: p.bg,
            padding: const EdgeInsets.fromLTRB(20, 12, 20, 28),
            child: Row(
              children: [
                Expanded(
                  child: Container(
                    height: 60,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: p.card,
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: Text(
                      '요청 거절',
                      style: g2Text(16, color: p.text, weight: FontWeight.w500),
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: GestureDetector(
                    behavior: HitTestBehavior.opaque,
                    onTap: () => demoGo(context, 'NChatThread.dc.html'),
                    child: Container(
                      height: 60,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: G2Palette.lime,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        '대화 열기',
                        style: g2Text(
                          16,
                          color: G2Palette.onLime,
                          weight: FontWeight.w700,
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

  /// 크리에이터의 한그릇 라멘 오퍼 방 줄. 실제 앱 대화 목록 줄(`ConversationRow`)처럼 이름 옆에 단계 꼬리
  /// `제안 중`, 아래에 마지막 메시지가 있고, 누르면 그 방(D3 오퍼 방)이 열린다.
  Widget _offerRoomRow(BuildContext context, G2Palette p) {
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: () => context.push(ChatThreadPage.offerRoomLocation),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        decoration: BoxDecoration(
          color: p.card,
          borderRadius: BorderRadius.circular(18),
        ),
        child: Row(
          children: [
            Container(
              width: 46,
              height: 46,
              clipBehavior: Clip.antiAlias,
              decoration: const BoxDecoration(
                color: Color(0xFFF6E3C8),
                shape: BoxShape.circle,
              ),
              child: const DemoPhoto(DemoImages.ramen, x: 50, y: 25),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text.rich(
                    TextSpan(
                      children: [
                        TextSpan(
                          text: '한그릇 라멘',
                          style: g2Text(
                            15,
                            color: p.text,
                            weight: FontWeight.w700,
                          ),
                        ),
                        TextSpan(
                          text: '  $proposingLabel',
                          style: g2Text(12, color: p.sub),
                        ),
                      ],
                    ),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                  const SizedBox(height: 2),
                  Text(
                    cardPreview,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: g2Text(13, color: p.sub),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _cell(G2Palette p, String k, String v) {
    return Container(
      padding: const EdgeInsets.all(12),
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
            style: g2Text(15, color: p.text, weight: FontWeight.w500),
          ),
        ],
      ),
    );
  }
}
