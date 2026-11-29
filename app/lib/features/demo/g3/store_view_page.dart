import 'package:flutter/material.dart';

import '../../../core/theme/cora_text_styles.dart';
import '../../store_browse/presentation/pages/store_detail_page.dart';
import '../shared/demo_collab_rules.dart';
import '../shared/demo_discovery_profile.dart';
import '../shared/demo_ui.dart';
import 'g3_common.dart';

/// D2 가게 오퍼 상세 · 크리에이터 (`NStoreView.dc.html`)
class StoreViewPage extends StatefulWidget {
  const StoreViewPage({super.key});

  @override
  State<StoreViewPage> createState() => _StoreViewPageState();
}

class _StoreViewPageState extends State<StoreViewPage> {
  bool _applied = false;
  final _pitchFocus = FocusNode();

  /// 이 화면이 보이는 가게. 08 짝 카드의 반쪽을 눌러 열었으면 그 가게, 아니면 캔버스의 한그릇 라멘이다.
  late final DemoStore _store;

  @override
  void initState() {
    super.initState();
    // 짝 카드가 남긴 값은 한 번만 쓴다: 다른 길(받은 오퍼, 보관함)로 연 D2가 캔버스 그대로 한그릇 라멘이게.
    _store = demoStoreViewPick.value;
    demoStoreViewPick.value = DemoStores.ramen;
  }

  @override
  void dispose() {
    _pitchFocus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final p = G3Palette.of(context);
    final top = MediaQuery.paddingOf(context).top;
    return Scaffold(
      backgroundColor: p.bg,
      body: DefaultTextStyle.merge(
        style: TextStyle(color: p.text),
        child: Stack(
          children: [
            Positioned.fill(
              child: SingleChildScrollView(
                // 아래 고정 영역(한 줄 제안 칸과 지원 / 지원했어요 상태 막대)에 가리지 않게 비운다.
                padding: const EdgeInsets.only(bottom: 200),
                child: Stack(
                  children: [
                    Positioned(
                      left: 0,
                      right: 0,
                      top: 0,
                      height: 280 + top,
                      child: _hero(context, p, top),
                    ),
                    Padding(
                      padding: EdgeInsets.only(top: 256 + top),
                      child: _sheet(p),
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
                color: p.bg,
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 28),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    _pitch(p),
                    _applied ? _appliedBar(p) : _applyBar(context, p),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _pitch(G3Palette p) {
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: _pitchFocus.requestFocus,
      child: Container(
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
        decoration: BoxDecoration(
          color: p.card,
          borderRadius: BorderRadius.circular(18),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              '이 가게라면 이렇게 찍겠다 · 한 줄 · 조회수가 없어도 지원할 수 있어요',
              style: TextStyle(fontSize: 12, color: p.sub),
            ),
            const SizedBox(height: 4),
            TextField(
              focusNode: _pitchFocus,
              cursorColor: p.text,
              style: TextStyle(fontSize: 15, color: p.text),
              decoration: InputDecoration(
                isDense: true,
                isCollapsed: true,
                border: InputBorder.none,
                enabledBorder: InputBorder.none,
                focusedBorder: InputBorder.none,
                contentPadding: EdgeInsets.zero,
                filled: false,
                hintText: _store.pitchHint,
                // 브라우저 기본 placeholder 색.
                hintStyle: const TextStyle(
                  fontSize: 15,
                  color: Color(0xFF757575),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _applyBar(BuildContext context, G3Palette p) {
    return Row(
      children: [
        Expanded(
          flex: 10,
          child: G3Pill(
            label: '내 방식으로 제안',
            background: p.dark
                ? const Color(0xFF2A2D33)
                : const Color(0xFFF2F3F5),
            color: p.dark ? const Color(0xFFF2F3F5) : g3Ink,
            height: 56,
            fontSize: 15,
            fontWeight: FontWeight.w500,
            onTap: () => demoGo(context, 'NCounter.dc.html'),
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          flex: 16,
          child: G3Pill(
            label: '조건 그대로 지원',
            background: p.accent,
            color: p.onAccent,
            height: 56,
            fontSize: 16,
            fontWeight: FontWeight.w700,
            onTap: () => setState(() => _applied = true),
          ),
        ),
      ],
    );
  }

  Widget _appliedBar(G3Palette p) {
    // 상태 막대는 라이트·다크 모두 카드 바탕, 취소 버튼은 흰 바탕에 어두운 글자다.
    final boxBg = p.card;
    final boxFg = p.text;
    const cancelBg = Color(0xFFFFFFFF);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
      decoration: BoxDecoration(
        color: boxBg,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Row(
        children: [
          Expanded(
            child: Text(
              '지원했어요. 사장님이 고르면 오퍼가 도착해요.',
              style: TextStyle(fontSize: 14, height: 1.5, color: boxFg),
            ),
          ),
          const SizedBox(width: 12),
          GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: () => setState(() => _applied = false),
            child: Container(
              height: 40,
              padding: const EdgeInsets.symmetric(horizontal: 14),
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: cancelBg,
                borderRadius: BorderRadius.circular(999),
              ),
              child: Text(
                '취소',
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w500,
                  color: g3Ink,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _hero(BuildContext context, G3Palette p, double top) {
    return Container(
      clipBehavior: Clip.hardEdge,
      decoration: const BoxDecoration(color: Color(0xFFF6E3C8)),
      child: Stack(
        children: [
          Positioned.fill(
            child: DemoPhoto(_store.asset, x: 50, y: _store.photoY),
          ),
          Positioned(
            left: 0,
            right: 0,
            bottom: 0,
            height: 160,
            child: const DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [Color(0x0017181C), Color(0xCC17181C)],
                ),
              ),
            ),
          ),
          Positioned(
            left: 10,
            top: 10 + top,
            child: Semantics(
              button: true,
              label: '뒤로',
              child: GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: () =>
                    demoBack(context, fallback: 'CreatorDiscover.dc.html'),
                child: Container(
                  width: 44,
                  height: 44,
                  alignment: Alignment.center,
                  decoration: const BoxDecoration(
                    color: Color(0xE6FFFFFF),
                    shape: BoxShape.circle,
                  ),
                  child: const DemoSvg(_backSvg, color: g3Ink, size: 22),
                ),
              ),
            ),
          ),
          Positioned(
            right: 14,
            top: 18 + top,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              decoration: BoxDecoration(
                color: const Color(0xEBFFFFFF),
                borderRadius: BorderRadius.circular(999),
              ),
              // 다크에서도 알약 바탕이 흰색이다. 글자색은 artifact 그대로 상속값(다크 #F2F3F5).
              child: Text(
                '소상공인',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w500,
                  color: p.text,
                ),
              ),
            ),
          ),
          Positioned(
            left: 20,
            right: 20,
            bottom: 40,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  _store.place,
                  style: const TextStyle(
                    fontSize: 13,
                    color: Color(0xFFE4E6EA),
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  _store.name,
                  style: TextStyle(
                    fontSize: 26,
                    fontWeight: FontWeight.w900,
                    letterSpacing: g3Ls(26, -0.04),
                    color: const Color(0xFFFFFFFF),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _sheet(G3Palette p) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.fromLTRB(20, 24, 20, 0),
      decoration: BoxDecoration(
        color: p.bg,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            '릴스 1편을 만들어 줄\n크리에이터를 찾아요',
            style: TextStyle(
              fontSize: 22,
              fontWeight: FontWeight.w900,
              letterSpacing: g3Ls(22, -0.04),
              height: 1.35,
              color: p.text,
            ),
          ),
          const SizedBox(height: 16),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: p.card,
              borderRadius: BorderRadius.circular(20),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('보상', style: TextStyle(fontSize: 12, color: p.text)),
                const SizedBox(height: 4),
                Text(
                  _store.reward,
                  style: TextStyle(
                    fontSize: 17,
                    fontWeight: FontWeight.w700,
                    color: p.text,
                  ),
                ),
                if (_store.rewardNote != null) ...[
                  const SizedBox(height: 2),
                  Text(
                    _store.rewardNote!,
                    style: TextStyle(fontSize: 13, color: p.text),
                  ),
                ],
              ],
            ),
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(child: _fact(p, '찍기 좋은 시간', '오후 3시 – 5시')),
              const SizedBox(width: 8),
              Expanded(child: _fact(p, '지원 조건', '팔로워 무관')),
            ],
          ),
          // 11/23 회의(설계 7.2): 예약이 필요한 가게면 방문 정보 바로 아래에 방문 전 예약 안내 한 줄. 실제 앱 D2와
          // 같은 글·자리다. A3에서 사장님이 끄면 사라진다.
          ValueListenableBuilder<bool>(
            valueListenable: demoReservationRequired,
            builder: (context, required, _) => required
                ? Padding(
                    padding: const EdgeInsets.only(top: 10),
                    child: Text(
                      StoreDetailPage.reservationNotice,
                      style: CoraTextStyles.meta.copyWith(color: p.text),
                    ),
                  )
                : const SizedBox.shrink(),
          ),
          if (_store.about != null) ...[
            const SizedBox(height: 14),
            Text(
              _store.about!,
              style: TextStyle(fontSize: 14, height: 1.6, color: p.sub),
            ),
          ],
        ],
      ),
    );
  }

  Widget _fact(G3Palette p, String dt, String dd) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        color: p.card,
        borderRadius: BorderRadius.circular(18),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(dt, style: TextStyle(fontSize: 12, color: p.sub)),
          const SizedBox(height: 2),
          Text(
            dd,
            style: TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w500,
              color: p.text,
            ),
          ),
        ],
      ),
    );
  }
}

/// 뒤로 아이콘. D1 캠페인 상세와 같은 모양이었고, D1을 지운 뒤 이 화면만 쓴다.
const String _backSvg =
    '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"></path></svg>';
