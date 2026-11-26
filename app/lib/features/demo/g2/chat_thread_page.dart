import 'package:flutter/material.dart';

import '../../chat/domain/conversation.dart' show OfferHead;
import '../../chat/presentation/chat_text.dart';
import '../../chat/presentation/widgets/chat_header.dart' show ChatTermsBar;
import '../../chat/presentation/widgets/system_line.dart';
import '../../offer_terms/domain/offer_terms.dart' show ContentFormat;
import '../demo_paths.dart';
import '../demo_role.dart';
import '../shared/demo_ui.dart';
import 'g2_palette.dart';

/// D3 대화방: 메시지 보내기, 대화 관리 시트, 첨부 메뉴.
///
/// 11/23 회의(설계 2026-11-25 5장): 가게 오퍼는 보내는 순간 사장님과 크리에이터의 대화방이 열린다(제안 단계 오퍼 방).
/// 사장님의 대화(하루 한 컵의 역제안)와 크리에이터(민의 옷장 기록)가 대화 목록에서 여는 한그릇 라멘 방([offerRoom])이
/// 그런 방이다. 둘은 서로 다른 오퍼다. 방 머리는 실제
/// 앱의 오퍼 방 머리(`chat_thread_page.dart`의 `_offerHead`)와 같은 위젯·문구이고, 조건을 바꾸는 길(`조건 수정 제안`)은
/// 없다(R12). 브랜드와 역할 없이 연 화면(캔버스)은 브랜드 협업 방 그대로다.
class ChatThreadPage extends StatefulWidget {
  const ChatThreadPage({super.key, this.offerRoom = false});

  /// 크리에이터가 대화 목록의 가게 줄로 연 오퍼 방이다. 크리에이터의 다른 길(메시지 요청 `대화 열기`, 보관함)은 브랜드
  /// 협업 방을 여므로, 이 방은 경로 끝의 [offerRoomQuery]로 따로 연다.
  final bool offerRoom;

  /// 크리에이터의 오퍼 방 주소 꼬리. `?room=offer`.
  static const offerRoomQuery = 'offer';

  /// 크리에이터가 대화 목록에서 여는 오퍼 방 주소.
  static const offerRoomLocation =
      '${DemoPaths.chatThread}?room=$offerRoomQuery';

  /// 오퍼 방 첫 안내 줄. 서버가 오퍼를 만들 때 남기는 `OFFER_SENT` 줄
  /// (`api/src/conversations/system-lines.ts`의 `{이름}님이 제안을 보냈어요.`)을 그대로 옮겼다. 이름은 오퍼를 만든 쪽이다.
  static String offerSentLine(String name) => '$name님이 제안을 보냈어요.';

  /// 판본 2 안내 줄. 같은 파일의 `OFFER_VERSION` 줄(`{이름}님이 판본 {n}을/를 보냈어요.`)을 판본 2로 옮겼다. 조사는
  /// 서버가 `josa('2', '을/를')`로 고른 `를`이다(`이`는 받침이 없다). 시연에는 판본 2 줄만 있어 번호를 고정한다.
  static String offerVersion2Line(String name) => '$name님이 판본 2를 보냈어요.';

  @override
  State<ChatThreadPage> createState() => _ChatThreadPageState();
}

class _ChatThreadPageState extends State<ChatThreadPage> {
  static const _pin =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#1F2A00" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4h6l-1 6 3 3H7l3-3z"></path><path d="M12 13v7"></path></svg>';
  static const _chevron =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#1F2A00" stroke-width="2.4" stroke-linecap="round"><path d="M9 5l7 7-7 7"></path></svg>';
  static const _dots =
      '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2"></circle><circle cx="12" cy="12" r="2"></circle><circle cx="12" cy="19" r="2"></circle></svg>';
  static const _plus =
      '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"></path></svg>';
  static const _sendIcon =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#1F2A00" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"></path></svg>';

  bool _menu = false;
  bool _attach = false;
  final List<String> _msgs = [];
  final _draft = TextEditingController();
  final _scroll = ScrollController();

  @override
  void dispose() {
    _draft.dispose();
    _scroll.dispose();
    super.dispose();
  }

  void _toggleMenu() => setState(() {
    _menu = !_menu;
    _attach = false;
  });

  void _send() {
    final t = _draft.text.trim();
    if (t.isEmpty) return;
    setState(() => _msgs.add(t));
    _draft.clear();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scroll.hasClients) _scroll.jumpTo(_scroll.position.maxScrollExtent);
    });
  }

  @override
  Widget build(BuildContext context) {
    final p = G2Palette.of(context);
    // 사장님의 대화 상대는 크리에이터다(브랜드의 캠페인 대화가 아니다). 문구는 D2·G2·F6 캔버스의 값을 쓴다.
    final store = demoRole.value == DemoRole.store;
    // 브랜드의 대화 상대는 크리에이터(서윤의 작은 취향)다. 같은 대화를 브랜드 쪽에서 보므로 말풍선 좌우가 바뀐다.
    final brand = demoRole.value == DemoRole.brand;
    // 크리에이터(민의 옷장 기록)가 대화 목록에서 연 한그릇 라멘 오퍼 방. 사장님의 하루 한 컵 방과는 다른 오퍼다:
    // 한그릇 라멘이 보낸 오퍼(A6)에 크리에이터가 판본 2를 보내 가게의 답을 기다린다(크리에이터 F3 대기 줄).
    final creatorOffer = widget.offerRoom && demoRole.value == DemoRole.creator;
    final offer = store || creatorOffer;
    final sentBg = p.dark ? const Color(0xFF0F1012) : G2Palette.lime;
    final sentFg = p.dark ? const Color(0xFFFFFFFF) : G2Palette.onLime;
    final bubbleShape = const BorderRadius.only(
      topLeft: Radius.circular(20),
      topRight: Radius.circular(20),
      bottomLeft: Radius.circular(20),
      bottomRight: Radius.circular(6),
    );

    Widget sent(String text) => Align(
      alignment: Alignment.centerRight,
      child: Container(
        constraints: const BoxConstraints(maxWidth: 270),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        decoration: BoxDecoration(color: sentBg, borderRadius: bubbleShape),
        child: Text(text, style: g2Text(15, color: sentFg, height: 1.5)),
      ),
    );

    Widget received(String text) => Align(
      alignment: Alignment.centerLeft,
      child: Container(
        constraints: const BoxConstraints(maxWidth: 270),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        decoration: BoxDecoration(
          color: p.card,
          borderRadius: const BorderRadius.only(
            topLeft: Radius.circular(20),
            topRight: Radius.circular(20),
            bottomRight: Radius.circular(20),
            bottomLeft: Radius.circular(6),
          ),
        ),
        child: Text(text, style: g2Text(15, color: p.text, height: 1.5)),
      ),
    );

    final messages = ListView(
      controller: _scroll,
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      children: [
        Center(
          child: Text('11월 10일', style: g2Text(12, color: p.sub)),
        ),
        const SizedBox(height: 10),
        // 오퍼 방은 오퍼를 만들 때 남긴 안내 줄로 시작한다(설계 5.3 안내 줄). 실제 앱의 안내 줄 위젯이다.
        // 사장님 방: 하루 한 컵이 가게 페이지에서 "내 방식으로 제안"으로 만든 오퍼라(12의 "버전 1 가게의 기본 조건 ·
        // 버전 2 하루 한 컵의 역제안") 줄 하나다. 크리에이터 방: 가게가 만든 오퍼에 크리에이터가 판본 2를 냈다.
        if (store) ...[
          SystemLine(text: ChatThreadPage.offerSentLine('하루 한 컵')),
          const SizedBox(height: 10),
        ],
        if (creatorOffer) ...[
          SystemLine(text: ChatThreadPage.offerSentLine('한그릇 라멘')),
          const SizedBox(height: 10),
          SystemLine(text: ChatThreadPage.offerVersion2Line('민의 옷장 기록')),
          const SizedBox(height: 10),
        ],
        if (brand)
          sent('주얼리를 먼저 7일 정도 사용해보신 뒤, 11월 16일 이후 촬영이 가능하실까요?')
        else if (creatorOffer)
          // 크리에이터 쪽에서 보므로 내 말이 오른쪽, 가게의 말이 왼쪽이다.
          sent('김 오르는 첫 숟가락을 슬로모션으로 찍을게요.')
        else
          Align(
            alignment: Alignment.centerLeft,
            child: Container(
              constraints: const BoxConstraints(maxWidth: 270),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              decoration: BoxDecoration(
                color: p.card,
                borderRadius: const BorderRadius.only(
                  topLeft: Radius.circular(20),
                  topRight: Radius.circular(20),
                  bottomRight: Radius.circular(20),
                  bottomLeft: Radius.circular(6),
                ),
              ),
              child: Text(
                store
                    ? '김 오르는 첫 숟가락을 슬로모션으로 찍을게요.'
                    : '주얼리를 먼저 7일 정도 사용해보신 뒤, 11월 16일 이후 촬영이 가능하실까요?',
                style: g2Text(15, color: p.text, height: 1.5),
              ),
            ),
          ),
        const SizedBox(height: 10),
        if (brand)
          received('네, 가능해요. 대신 23일부터 시작하면 더 여유 있게 쓸 수 있어요.')
        else if (creatorOffer)
          received('오후 3시에서 5시 사이에 오시면 찍기 좋아요.')
        else
          sent(
            store
                ? '오후 3시에서 5시 사이에 오시면 찍기 좋아요.'
                : '네, 가능해요. 대신 23일부터 시작하면 더 여유 있게 쓸 수 있어요.',
          ),
        const SizedBox(height: 10),
        Align(
          // 콘텐츠 카드는 크리에이터가 보낸다. 사장님에게는 상대가 보낸 카드라 왼쪽에 놓인다.
          alignment: store || brand
              ? Alignment.centerLeft
              : Alignment.centerRight,
          child: GestureDetector(
            // 크리에이터 오퍼 방의 카드는 제안 보기와 같은 곳(F2)을 연다.
            onTap: () => demoGo(
              context,
              creatorOffer ? 'NReviewSend.dc.html' : 'Proposal.dc.html',
            ),
            child: Container(
              width: 220,
              clipBehavior: Clip.antiAlias,
              decoration: BoxDecoration(
                color: p.card,
                borderRadius: BorderRadius.circular(20),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  SizedBox(
                    height: 120,
                    width: double.infinity,
                    // 카드는 보낸 크리에이터의 작품 사진이다: 사장님 방은 하루 한 컵, 크리에이터 방은 나(민의 옷장 기록).
                    child: ColoredBox(
                      color: store
                          ? const Color(0xFFF3E3D3)
                          : creatorOffer
                          ? const Color(0xFFD9DCE6)
                          : G2Palette.photoCream,
                      child: store
                          ? const DemoPhoto(DemoImages.onecup, x: 50, y: 40)
                          : creatorOffer
                          ? const DemoPhoto(DemoImages.minCloset, x: 50, y: 40)
                          : const DemoPhoto(DemoImages.seoyun, x: 40, y: 40),
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 10,
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('콘텐츠 카드', style: g2Text(12, color: p.sub)),
                        const SizedBox(height: 2),
                        Text(
                          '이런 분위기로 찍을게요',
                          style: g2Text(
                            14,
                            color: p.text,
                            weight: FontWeight.w500,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
        for (final m in _msgs) ...[const SizedBox(height: 10), sent(m)],
      ],
    );

    return DemoFrame(
      background: p.bg,
      children: [
        // 머리글
        Positioned(
          left: 0,
          right: 0,
          top: 0,
          height: 64,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 8),
            child: Row(
              children: [
                GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: () => demoBack(context, fallback: 'Chat.dc.html'),
                  child: SizedBox(
                    width: 44,
                    height: 44,
                    child: Center(
                      child: DemoSvg(G2Icons.back, color: p.text, size: 24),
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                Container(
                  width: 40,
                  height: 40,
                  clipBehavior: Clip.antiAlias,
                  decoration: BoxDecoration(
                    color: store
                        ? const Color(0xFFF3E3D3)
                        : creatorOffer
                        ? const Color(0xFFF6E3C8)
                        : brand
                        ? G2Palette.photoCream
                        : G2Palette.photoGreen,
                    shape: BoxShape.circle,
                  ),
                  child: store
                      ? const DemoPhoto(DemoImages.onecup, x: 50, y: 25)
                      : creatorOffer
                      ? const DemoPhoto(DemoImages.ramen, x: 50, y: 25)
                      : brand
                      ? const DemoPhoto(DemoImages.seoyun, x: 40, y: 30)
                      : const DemoPhoto(DemoImages.moaStudio, x: 62, y: 40),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text(
                        store
                            ? '하루 한 컵'
                            : creatorOffer
                            ? '한그릇 라멘'
                            : brand
                            ? '서윤의 작은 취향'
                            : '모아 스튜디오',
                        style: g2Text(
                          16,
                          color: p.text,
                          weight: FontWeight.w700,
                        ),
                      ),
                      Text(
                        // 오퍼 방 이름 아래 줄은 실제 앱처럼 가게 이름이다(서버 `contextLabel`이 오퍼 방에서는 가게
                        // 이름이라 크리에이터에게는 이름과 같은 줄이 된다).
                        offer
                            ? '한그릇 라멘'
                            : brand
                            ? '소품 · 데일리룩 · 팔로워 8,200명'
                            : '느린 결, 일상의 주얼리 캠페인',
                        style: g2Text(12, color: p.sub),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: _toggleMenu,
                  child: SizedBox(
                    width: 44,
                    height: 44,
                    child: Center(
                      child: DemoSvg(_dots, color: p.sub, size: 22),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
        if (offer)
          // 제안 단계 오퍼 방(설계 5.3): 머리 상자 바로 아래에서 메시지가 시작한다. 요약 줄이 접히면 상자 높이가
          // 바뀌어서 메시지 목록 위치를 고정하지 않고 상자 아래에 잇는다.
          Positioned(
            left: 0,
            right: 0,
            top: 64,
            bottom: 96,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _offerHead(store),
                const SizedBox(height: 12),
                Expanded(child: messages),
              ],
            ),
          )
        else ...[
          // 합의 요약 띠
          Positioned(
            left: 16,
            right: 16,
            top: 64,
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: () => demoGo(context, 'Agreement.dc.html'),
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 16,
                  vertical: 12,
                ),
                decoration: BoxDecoration(
                  color: p.card,
                  borderRadius: BorderRadius.circular(18),
                ),
                child: Row(
                  children: [
                    const DemoSvg(_pin, size: 16),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        store
                            ? '카드뉴스 1편, 식사권 2인 + 3만 원\n조건 버전 2 · 내가 응답할 차례'
                            : brand
                            ? '릴스 1편, 35만 원 + 제품, 11월 23일 시작\n조건 버전 2 · 내가 응답할 차례'
                            : '릴스 1편, 35만 원 + 제품, 11월 23일 시작\n조건 버전 2 · 브랜드 확인 대기',
                        style: g2Text(13, color: p.text, height: 1.45),
                      ),
                    ),
                    const SizedBox(width: 10),
                    const DemoSvg(_chevron, size: 16),
                  ],
                ),
              ),
            ),
          ),
          // 메시지 목록
          Positioned(left: 0, right: 0, top: 138, bottom: 96, child: messages),
        ],
        // 입력줄
        Positioned(
          left: 0,
          right: 0,
          bottom: 0,
          child: Container(
            color: p.bg,
            padding: const EdgeInsets.fromLTRB(12, 10, 12, 28),
            child: Row(
              children: [
                // 사장님의 오퍼 방에는 더하기 버튼이 없다: 보낼 콘텐츠 카드가 없고 조건 수정 제안도 없다(실제 앱 R12).
                if (!store) ...[
                  GestureDetector(
                    behavior: HitTestBehavior.opaque,
                    onTap: () => setState(() => _attach = !_attach),
                    child: Container(
                      width: 48,
                      height: 48,
                      decoration: BoxDecoration(
                        color: p.card,
                        shape: BoxShape.circle,
                      ),
                      child: Center(
                        child: DemoSvg(_plus, color: p.text, size: 20),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                ],
                Expanded(
                  child: Container(
                    height: 48,
                    padding: const EdgeInsets.fromLTRB(16, 0, 6, 0),
                    decoration: BoxDecoration(
                      color: p.card,
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _draft,
                            style: g2Text(15, color: p.text),
                            cursorColor: p.text,
                            textInputAction: TextInputAction.send,
                            onSubmitted: (_) => _send(),
                            decoration: InputDecoration(
                              isCollapsed: true,
                              border: InputBorder.none,
                              hintText: '메시지를 입력하세요',
                              hintStyle: g2Text(15, color: p.sub),
                            ),
                          ),
                        ),
                        const SizedBox(width: 6),
                        GestureDetector(
                          behavior: HitTestBehavior.opaque,
                          onTap: _send,
                          child: Container(
                            width: 38,
                            height: 38,
                            decoration: const BoxDecoration(
                              color: G2Palette.lime,
                              shape: BoxShape.circle,
                            ),
                            child: const Center(
                              child: DemoSvg(_sendIcon, size: 16),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
        // 첨부 메뉴
        if (_attach)
          Positioned(
            left: 12,
            bottom: 92,
            width: 220,
            child: Container(
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(
                color: p.bg,
                borderRadius: BorderRadius.circular(20),
                boxShadow: const [
                  BoxShadow(
                    color: Color.fromRGBO(23, 24, 28, 0.16),
                    offset: Offset(0, 12),
                    blurRadius: 32,
                  ),
                ],
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  // 콘텐츠 올리기(B6)는 크리에이터 화면이라 다른 역할의 첨부 메뉴에서는 뺀다.
                  if (demoCanOpen('NUpload.dc.html'))
                    _menuItem(p, '내 콘텐츠 카드', 'NUpload.dc.html'),
                  // 오퍼 방에서는 조건을 바꾸지 않는다. 판본은 제안 보기에서 낸다(설계 R12).
                  if (!offer) _menuItem(p, '조건 수정 제안', 'Agreement.dc.html'),
                ],
              ),
            ),
          ),
        // 대화 관리 시트
        if (_menu) ...[
          Positioned.fill(
            child: ColoredBox(color: const Color.fromRGBO(15, 16, 18, 0.4)),
          ),
          Positioned(
            left: 0,
            right: 0,
            bottom: 0,
            child: Container(
              padding: const EdgeInsets.only(top: 12, bottom: 28),
              decoration: BoxDecoration(
                color: p.bg,
                borderRadius: const BorderRadius.vertical(
                  top: Radius.circular(28),
                ),
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    width: 40,
                    height: 5,
                    margin: const EdgeInsets.only(bottom: 8),
                    decoration: BoxDecoration(
                      color: p.line,
                      borderRadius: BorderRadius.circular(3),
                    ),
                  ),
                  for (final label in const ['알림 끄기', '차단하기', '신고하기'])
                    GestureDetector(
                      behavior: HitTestBehavior.opaque,
                      onTap: _toggleMenu,
                      child: Container(
                        height: 56,
                        width: double.infinity,
                        alignment: Alignment.centerLeft,
                        padding: const EdgeInsets.symmetric(horizontal: 24),
                        child: Text(label, style: g2Text(16, color: p.text)),
                      ),
                    ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
                    child: GestureDetector(
                      behavior: HitTestBehavior.opaque,
                      onTap: _toggleMenu,
                      child: Container(
                        height: 52,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: p.card,
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: Text(
                          '닫기',
                          style: g2Text(
                            15,
                            color: p.text,
                            weight: FontWeight.w500,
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
      ],
    );
  }

  /// 제안 단계 오퍼 방의 머리 상자. 실제 앱의 `ChatTermsBar`에 실제 문구 함수(`offerHeadSummary`·`offerHeadStatus`)로
  /// 최신 판본 한 줄과 차례 한 줄을 넣고, 오른쪽 `제안 보기`가 제안 상세를 연다. 판본은 각 쪽 제안함(F3) 줄과 같다:
  /// 사장님에게는 하루 한 컵의 역제안 판본 2(카드뉴스 1편, 12와 같은 최대 30,000원)에 답할 차례이고, 크리에이터에게는
  /// 한그릇 라멘의 오퍼에 자기가 보낸 판본 2(릴스 1편, F2와 같은 최대 30,000원)의 답을 기다리는 중이다(두 머리는 서로 다른
  /// 오퍼다).
  Widget _offerHead(bool store) {
    final head = OfferHead(
      version: 2,
      format: store ? ContentFormat.cardNews : ContentFormat.reels,
      pieces: 1,
      maxCashBurden: 30000,
      myTurn: store,
    );
    return ChatTermsBar(
      summary: offerHeadSummary(head),
      status: offerHeadStatus(head),
      actionLabel: ChatTexts.viewProposal,
      // 제안 상세: 사장님은 F3 `응답하기`가 여는 12, 크리에이터는 F3 대기 줄이 여는 F2다.
      onAction: () =>
          demoGo(context, store ? 'Agreement.dc.html' : 'NReviewSend.dc.html'),
    );
  }

  Widget _menuItem(G2Palette p, String label, String canvasFile) {
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: () => demoGo(context, canvasFile),
      child: Container(
        height: 48,
        width: double.infinity,
        alignment: Alignment.centerLeft,
        padding: const EdgeInsets.symmetric(horizontal: 12),
        child: Text(label, style: g2Text(15, color: p.text)),
      ),
    );
  }
}
