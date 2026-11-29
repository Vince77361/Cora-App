import 'package:flutter/material.dart';

import '../demo_role.dart';
import '../shared/demo_collab_rules.dart';
import '../shared/demo_delivery.dart';
import '../shared/demo_discovery_profile.dart';
import '../shared/demo_naver_search.dart';
import '../shared/demo_ui.dart';
import 'g6_ui.dart';

class _Role {
  const _Role(this.side, this.title, this.desc, this.href, this.next);
  final String side;
  final String title;
  final String desc;
  final String href;
  final String next;
}

/// A1 시작 · 역할 선택 (NRole)
class RolePage extends StatefulWidget {
  const RolePage({super.key});

  @override
  State<RolePage> createState() => _RolePageState();
}

class _RolePageState extends State<RolePage> {
  static const _items = [
    // 광고주 카드: 실제 앱 A1(`role_select_page.dart`)과 같은 문구다(광고주 통합 설계 M3).
    _Role(
      '일을 맡기는 쪽',
      '내 가게를 알리고 싶어요',
      '식당, 카페, 미용실, 공방부터 팝업 스토어까지',
      // 가게 등록은 네이버에서 내 가게 찾기(실제 앱의 첫 화면)로 시작한다. 링크로 시작하기(A2)는 그 화면 아래 링크다.
      'NNaverSearch.dc.html',
      '가게 링크로 시작하기',
    ),
    _Role(
      '일을 하는 쪽',
      '콘텐츠를 만들고 싶어요',
      '팔로워가 적어도 누구나 시작할 수 있어요',
      'Principles.dc.html',
      '내 협업 원칙 정하기',
    ),
  ];
  static const _checkSvg =
      '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"></path></svg>';

  int _pick = 0;

  @override
  Widget build(BuildContext context) {
    final p = G6Palette.of(context);
    final dark = p.dark;
    final cur = _items[_pick];
    return DemoFrame(
      background: p.bg,
      children: [
        Positioned.fill(
          child: SingleChildScrollView(
            padding: const EdgeInsets.only(bottom: 120),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(24, 72, 24, 0),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          DemoSvg(g6LogoSvg, color: p.text, size: 28),
                          const SizedBox(width: 6),
                          Text(
                            'cora',
                            style: g6Text(
                              26,
                              p.text,
                              weight: FontWeight.w900,
                              ls: -0.05,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 36),
                      Text(
                        '어떤 일로\n오셨나요?',
                        style: g6Text(
                          32,
                          p.text,
                          weight: FontWeight.w900,
                          ls: -0.05,
                          height: 1.25,
                        ),
                      ),
                      const SizedBox(height: 12),
                      Text(
                        '고른 역할에 맞는 첫 화면을 보여드려요. 나중에 바꿀 수 있어요.',
                        style: g6Text(15, p.sub, height: 1.6),
                      ),
                    ],
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 32, 16, 0),
                  child: Column(
                    children: [
                      for (var i = 0; i < _items.length; i++) ...[
                        if (i > 0) const SizedBox(height: 10),
                        _card(p, dark, i),
                      ],
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
        G6BottomBar(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              G6PillButton(
                label: cur.next,
                bg: G6Palette.lime,
                fg: G6Palette.onLime,
                // 역할의 첫 화면에 들어가면 로그인 쪽 화면을 비운다. 홈에서 뒤로 밀어 로그인으로 돌아가지 않게.
                onTap: () {
                  // 고른 역할을 기억한다. 이 뒤의 링크와 하단 메뉴는 이 역할의 화면 안에서만 돈다.
                  // 카드 순서는 DemoRole 순서(사장님, 크리에이터)와 같다.
                  demoRole.value = DemoRole.values[_pick];
                  // 역할이 바뀌면 앞 역할이 고른 납품일과 A3에서 바꾼 예약 필수를 버린다.
                  resetDemoDelivery();
                  resetDemoReservation();
                  // 크리에이터가 바꾼 대표 게시물·블로그 확인, 짝 카드에서 고른 가게도 처음으로 돌린다.
                  resetDemoDiscoveryProfile();
                  // N1에서 고른 네이버 가게도 비운다. 다음 시연의 A3가 앞 시연의 가게로 열리지 않게.
                  resetDemoStorePagePick();
                  demoReset(context, cur.href);
                },
              ),
              const SizedBox(height: 6),
              GestureDetector(
                behavior: HitTestBehavior.opaque,
                // 캔버스는 지운 01(`Main`)로 가서 역할이 없으면 A1에 머물렀다. 소유자 결정(2026-11-29): 역할 없이
                // 둘러보면 크리에이터 발견(08, 가게 짝 카드)으로 간다. 역할이 있으면 전처럼 그 역할의 홈이다(사장님은
                // `demo_role.dart`의 되돌림 표가 홈으로 보낸다). 홈에 들어가는 것이라 쌓지 않고 새로 시작한다.
                onTap: () => demoReset(context, 'CreatorDiscover.dc.html'),
                child: Container(
                  height: 44,
                  alignment: Alignment.center,
                  child: Text(
                    '등록 없이 먼저 둘러보기',
                    style: g6Text(14, p.sub, weight: FontWeight.w500),
                  ),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _card(G6Palette p, bool dark, int i) {
    final it = _items[i];
    final on = i == _pick;
    final bg = on
        ? (dark ? const Color(0xFF33363D) : const Color(0xFFE3E5E9))
        : (dark ? const Color(0xFF2A2D33) : const Color(0xFFFFFFFF));
    final fg = dark ? const Color(0xFFF2F3F5) : const Color(0xFF17181C);
    final dot = on
        ? G6Palette.lime
        : (dark ? const Color(0xFF2A2D33) : const Color(0xFFE6E8EB));
    final check = on ? G6Palette.onLime : Colors.transparent;
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: () => setState(() => _pick = i),
      child: Container(
        constraints: const BoxConstraints(minHeight: 92),
        width: double.infinity,
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 18),
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.circular(24),
          boxShadow: on
              ? null
              : const [
                  BoxShadow(
                    color: Color.fromRGBO(23, 24, 28, 0.06),
                    offset: Offset(0, 8),
                    blurRadius: 24,
                  ),
                ],
        ),
        child: Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Opacity(
                    opacity: 0.75,
                    child: Text(
                      it.side,
                      style: g6Text(12, fg, weight: FontWeight.w500),
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    it.title,
                    style: g6Text(19, fg, weight: FontWeight.w700, ls: -0.02),
                  ),
                  const SizedBox(height: 4),
                  Opacity(
                    opacity: 0.8,
                    child: Text(it.desc, style: g6Text(13, fg)),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 16),
            Container(
              width: 24,
              height: 24,
              alignment: Alignment.center,
              decoration: BoxDecoration(color: dot, shape: BoxShape.circle),
              child: DemoSvg(_checkSvg, color: check, size: 13),
            ),
          ],
        ),
      ),
    );
  }
}
