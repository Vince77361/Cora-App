import 'package:flutter/material.dart';

import '../../../core/theme/cora_colors.dart';
import '../../../core/theme/cora_shadows.dart';
import '../../../core/theme/cora_shapes.dart';
import '../../../core/theme/cora_text_styles.dart';
import '../../../core/ui/cora_pressable.dart';
import '../../store_onboarding/presentation/pages/store_edit_page.dart';
import '../shared/demo_collab_rules.dart';
import '../shared/demo_naver_search.dart';
import '../shared/demo_ui.dart';
import 'g5_common.dart';

/// A3 자동 생성된 가게 페이지 (`NStorePage.dc.html`)
///
/// N1에서 네이버 후보를 골라 들어오면([demoStorePagePick]) 그 가게의 이름과 `업종, 동네` 줄을 보인다. 사진·대표 메뉴·
/// 영업시간·좌석·찍기 좋은 시간·꼬리표 줄은 네이버가 주지 않는 값이라(실제 앱도 나중에 채운다) 캔버스 값 그대로다.
/// 다른 길로 열면 캔버스의 한그릇 라멘이다.
class StorePagePage extends StatefulWidget {
  const StorePagePage({super.key});

  /// 캔버스의 가게 이름과 사진 위 작은 줄.
  static const canvasName = '한그릇 라멘';
  static const canvasPlace = '라멘집, 성수동';

  /// 고른 후보의 사진 위 작은 줄: `업종, 동네`. 동네가 없으면 구·군을 쓰고, 둘 다 없으면 빈 글이다.
  static String placeLine(DemoNaverPlace place) =>
      [place.category, place.neighborhood ?? place.regionSigungu]
          .where((t) => t != null && t.trim().isNotEmpty)
          .map((t) => t!.trim())
          .join(', ');

  @override
  State<StorePagePage> createState() => _StorePagePageState();
}

class _StorePagePageState extends State<StorePagePage> {
  late final String _name;
  late final String _place;

  @override
  void initState() {
    super.initState();
    // 고른 가게는 한 번만 쓴다: 다른 길로 연 A3가 앞에서 고른 가게로 남지 않게.
    final picked = demoStorePagePick.value;
    demoStorePagePick.value = null;
    // 이름은 지점까지 붙은 네이버 이름 그대로다(실제 서버도 이 이름으로 가게를 만든다).
    _name = picked?.name.trim() ?? StorePagePage.canvasName;
    _place = picked == null
        ? StorePagePage.canvasPlace
        : StorePagePage.placeLine(picked);
  }

  @override
  Widget build(BuildContext context) {
    final pal = G5Palette.of(context);
    final badgeStar =
        '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="${pal.dark ? '#F2F3F5' : '#17181C'}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"></path></svg>';
    return DemoFrame(
      background: pal.bg,
      children: [
        Positioned.fill(
          child: SingleChildScrollView(
            padding: const EdgeInsets.only(bottom: 120),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                G5Header(
                  pal: pal,
                  onBack: () =>
                      demoBack(context, fallback: 'NStoreLink.dc.html'),
                  center: const SizedBox.shrink(),
                  right: '2 / 3',
                ),
                G5Progress(pal: pal, fraction: 0.67),
                Container(
                  margin: const EdgeInsets.fromLTRB(16, 4, 16, 0),
                  height: 300,
                  decoration: BoxDecoration(
                    color: const Color(0xFFF6E3C8),
                    borderRadius: BorderRadius.circular(28),
                  ),
                  clipBehavior: Clip.antiAlias,
                  child: Stack(
                    children: [
                      const Positioned.fill(
                        child: DemoPhoto(DemoImages.ramen, x: 50, y: 45),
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
                              colors: [
                                Color.fromRGBO(23, 24, 28, 0),
                                Color.fromRGBO(23, 24, 28, 0.75),
                              ],
                            ),
                          ),
                        ),
                      ),
                      Positioned(
                        left: 14,
                        top: 14,
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 6,
                          ),
                          decoration: BoxDecoration(
                            color: const Color.fromRGBO(255, 255, 255, 0.92),
                            borderRadius: BorderRadius.circular(999),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              DemoSvg(badgeStar, size: 14),
                              const SizedBox(width: 6),
                              Text(
                                '링크에서 자동으로 만들었어요',
                                style: g5Text(
                                  12,
                                  G5Palette.ink,
                                  weight: FontWeight.w500,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                      Positioned(
                        left: 18,
                        right: 18,
                        bottom: 16,
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            if (_place.isNotEmpty) ...[
                              Text(
                                _place,
                                style: g5Text(13, const Color(0xFFE4E6EA)),
                              ),
                              const SizedBox(height: 2),
                            ],
                            Text(
                              _name,
                              style: g5Text(
                                26,
                                const Color(0xFFFFFFFF),
                                weight: FontWeight.w900,
                                letterSpacing: -0.04,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                Container(
                  margin: const EdgeInsets.fromLTRB(16, 10, 16, 0),
                  padding: const EdgeInsets.symmetric(
                    horizontal: 14,
                    vertical: 10,
                  ),
                  decoration: BoxDecoration(
                    color: pal.card,
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Flexible(
                        child: Text.rich(
                          TextSpan(
                            text: 'cora.page/l/hangeureut-ramen ',
                            children: [
                              TextSpan(
                                text: '· 공개 페이지',
                                style: TextStyle(color: pal.sub),
                              ),
                            ],
                          ),
                          style: g5Text(13, pal.text),
                        ),
                      ),
                      Text(
                        '공유',
                        style: g5Text(13, pal.text, weight: FontWeight.w500),
                      ),
                    ],
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
                  child: Column(
                    children: [
                      IntrinsicHeight(
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Expanded(
                              child: _fact(pal, '대표 메뉴', '돈코츠 라멘 11,000원'),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: _fact(pal, '영업시간', '11:30 – 21:00'),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 8),
                      IntrinsicHeight(
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Expanded(child: _fact(pal, '좌석', '18석, 바 좌석')),
                            const SizedBox(width: 8),
                            Expanded(
                              child: _fact(pal, '찍기 좋은 시간', '오후 3시 – 5시'),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                // 11/23 회의(설계 7.2): 사장님이 켜고 끄는 예약 필수. 켜면 크리에이터의 D2·A7에 방문 전 예약 안내가 보인다.
                const Padding(
                  padding: EdgeInsets.fromLTRB(16, 8, 16, 0),
                  child: _ReservationSwitch(),
                ),
                Container(
                  margin: const EdgeInsets.fromLTRB(16, 12, 16, 0),
                  padding: const EdgeInsets.symmetric(
                    horizontal: 16,
                    vertical: 14,
                  ),
                  decoration: BoxDecoration(
                    color: pal.card,
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            '이런 가게가 맞나요? · 탭해서 고치기',
                            style: g5Text(
                              12,
                              pal.text,
                              weight: FontWeight.w500,
                            ),
                          ),
                          Container(
                            height: 32,
                            padding: const EdgeInsets.symmetric(horizontal: 12),
                            alignment: Alignment.center,
                            decoration: BoxDecoration(
                              color: const Color.fromRGBO(31, 42, 0, 0.08),
                              borderRadius: BorderRadius.circular(999),
                            ),
                            child: Text(
                              '고치기',
                              style: g5Text(
                                12,
                                pal.dark
                                    ? const Color(0xFFE4FFB0)
                                    : G5Palette.limeInk,
                                weight: FontWeight.w500,
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Text(
                        '#진한국물 #바좌석 #조용한오후 · 손님들이 자주 한 말: “국물이 진해요”, “혼밥하기 좋아요”. 공개 페이지에는 크리에이터 지원하기 버튼이 보여요.',
                        style: g5Text(15, pal.text, height: 1.55),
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
                  child: G5BigButton(
                    label: 'AI로 직접 제작',
                    background: pal.dark
                        ? const Color(0xFF2A2D33)
                        : const Color(0xFFF2F3F5),
                    foreground: pal.dark
                        ? const Color(0xFFF2F3F5)
                        : G5Palette.ink,
                    size: 15,
                    weight: FontWeight.w500,
                    onTap: () => demoGo(context, 'NStoreAI.dc.html'),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  flex: 16,
                  child: G5BigButton(
                    label: '크리에이터 모집',
                    background: G5Palette.lime,
                    foreground: G5Palette.limeInk,
                    onTap: () => demoGo(context, 'NBudget.dc.html'),
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _fact(G5Palette pal, String term, String value) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        color: pal.card,
        borderRadius: BorderRadius.circular(18),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(term, style: g5Text(12, pal.sub)),
          const SizedBox(height: 4),
          Text(value, style: g5Text(15, pal.text, weight: FontWeight.w500)),
        ],
      ),
    );
  }
}

/// `예약이 필요한 가게예요` 스위치 줄. 실제 앱 A3 고치기 화면의 스위치 상자(`store_edit_page.dart`의
/// `_ReservationSwitchBox`)와 같은 모양이다: 왼쪽 글자, 오른쪽 48 x 28 스위치(켜짐 `accent`·꺼짐 `switchTrackOff`,
/// 손잡이 22). 상자 바탕만 이 화면의 다른 칸과 같은 카드색이다. 누르면 시연 전체의 예약 필수 값이 바뀐다.
class _ReservationSwitch extends StatelessWidget {
  const _ReservationSwitch();

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final pal = G5Palette.of(context);
    return ValueListenableBuilder<bool>(
      valueListenable: demoReservationRequired,
      builder: (context, on, _) {
        void toggle() => demoReservationRequired.value = !on;
        // 실제 `_ReservationSwitchBox`와 같은 의미 묶음: 상자 전체가 켜짐 상태를 가진 한 칸이고, 안쪽 글자는 따로 읽지 않는다.
        return Semantics(
          container: true,
          toggled: on,
          label: StoreEditPage.reservationRequired,
          onTap: toggle,
          child: ExcludeSemantics(
            child: CoraPressable(
              onTap: toggle,
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 18,
                  vertical: 14,
                ),
                decoration: BoxDecoration(
                  color: pal.card,
                  borderRadius: BorderRadius.circular(CoraRadius.field),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        StoreEditPage.reservationRequired,
                        style: CoraTextStyles.bodyLarge.copyWith(
                          fontWeight: FontWeight.w400,
                          color: pal.text,
                        ),
                      ),
                    ),
                    const SizedBox(width: 12),
                    DecoratedBox(
                      decoration: BoxDecoration(
                        color: on ? c.accent : c.switchTrackOff,
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: SizedBox(
                        width: 48,
                        height: 28,
                        child: Stack(
                          children: [
                            Positioned(
                              top: 3,
                              left: on ? 23 : 3,
                              child: DecoratedBox(
                                decoration: BoxDecoration(
                                  color: c.switchKnob,
                                  shape: BoxShape.circle,
                                  boxShadow: CoraShadows.switchKnob,
                                ),
                                child: const SizedBox.square(dimension: 22),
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
          ),
        );
      },
    );
  }
}
