import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../core/navigation/cora_transitions.dart';
import '../../../core/regions.dart';
import '../../../core/theme/cora_text_styles.dart';
import '../../creator_profile/presentation/creator_profile_text.dart';
import '../shared/demo_discovery_profile.dart';
import '../shared/demo_ui.dart';
import 'g7_ui.dart';

/// E6 프로필 수정 (`NEditProfile.dc.html`)
class EditProfilePage extends StatefulWidget {
  const EditProfilePage({super.key});

  @override
  State<EditProfilePage> createState() => _EditProfilePageState();
}

class _EditProfilePageState extends State<EditProfilePage> {
  static const _cameraSvg =
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"></path><circle cx="12" cy="13" r="3.5"></circle></svg>';

  final _name = TextEditingController(text: '민의 옷장 기록');
  final _bio = TextEditingController(
    text: '같은 옷을 여러 방식으로 입어봐요. 출근룩과 주말룩을 주로 올려요.',
  );
  final _fee = TextEditingController(text: '30만 원부터');
  final _date = TextEditingController(text: '11월 16일 이후');

  /// 11/23 회의 (나) 설계 2.3·4.4·5장: C1과 같은 활동 지역(전국 포함)·구·군·소개 글자 수·네이버 블로그 칸.
  final _sigungu = TextEditingController();
  final _blog = TextEditingController(text: demoBlogId);
  String? _sido = '서울특별시';
  bool _nationwide = false;

  /// 소개 글의 최대 글자 수(실제 앱 C1 `_bioMaxLength`, 서버 검사와 같다).
  static const _bioMaxLength = 100;

  @override
  void dispose() {
    _name.dispose();
    _bio.dispose();
    _fee.dispose();
    _date.dispose();
    _sigungu.dispose();
    _blog.dispose();
    super.dispose();
  }

  /// 실제 앱 C1의 시·도 시트와 같다: 맨 위 `전국 (지역 상관없음)`, 그 아래 17개.
  Future<void> _chooseRegion() async {
    FocusManager.instance.primaryFocus?.unfocus();
    final current = _nationwide ? CreatorProfileText.nationwideRow : _sido;
    final picked = await Navigator.of(context, rootNavigator: true)
        .push<String>(
          CoraTransitions.sheet<String>(
            _SidoSheet(selected: current),
          ).createRoute(context),
        );
    if (picked == null || !mounted) return;
    setState(() {
      if (picked == CreatorProfileText.nationwideRow) {
        // 전국이면 구·군 칸이 사라지므로 칸의 글자도 함께 비운다(실제 앱과 같다).
        _sigungu.clear();
        _nationwide = true;
        _sido = null;
      } else {
        _nationwide = false;
        _sido = picked;
      }
    });
  }

  Widget _regionTile(G7Colors c) {
    final value = _nationwide ? CreatorProfileText.nationwideValue : _sido;
    return Semantics(
      container: true,
      button: true,
      child: GestureDetector(
        key: const ValueKey('demo-edit-profile-region'),
        behavior: HitTestBehavior.opaque,
        onTap: _chooseRegion,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
          decoration: BoxDecoration(
            color: c.surface,
            borderRadius: BorderRadius.circular(20),
          ),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('활동 지역', style: TextStyle(fontSize: 12, color: c.sub)),
                    const SizedBox(height: 4),
                    Text(
                      value ?? '시·도 고르기',
                      style: TextStyle(
                        fontSize: 16,
                        color: value == null ? c.sub : c.text,
                      ),
                    ),
                  ],
                ),
              ),
              DemoSvg(_chevronDownSvg, color: c.sub, size: 18),
            ],
          ),
        ),
      ),
    );
  }

  static const _chevronDownSvg =
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"></path></svg>';

  Widget _field(
    G7Colors c,
    String label,
    TextEditingController ctrl, {
    double size = 16,
    int lines = 1,
    double? height,
    String? hint,
    int? maxLength,
    String Function(int count)? counter,
  }) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: TextStyle(fontSize: 12, color: c.sub)),
          const SizedBox(height: 4),
          TextField(
            controller: ctrl,
            minLines: lines,
            maxLines: lines,
            cursorColor: c.text,
            inputFormatters: [
              if (maxLength != null)
                LengthLimitingTextInputFormatter(maxLength),
            ],
            style: TextStyle(fontSize: size, height: height, color: c.text),
            decoration: InputDecoration(
              isDense: true,
              isCollapsed: true,
              contentPadding: EdgeInsets.zero,
              border: InputBorder.none,
              enabledBorder: InputBorder.none,
              focusedBorder: InputBorder.none,
              filled: false,
              hintText: hint,
              hintStyle: TextStyle(
                fontSize: size,
                height: height,
                color: c.sub,
              ),
            ),
          ),
          // 소개 글처럼 글자 수 한도가 있는 칸은 오른쪽 아래에 지금 글자 수를 보인다(실제 앱 C1).
          if (counter != null)
            ValueListenableBuilder<TextEditingValue>(
              valueListenable: ctrl,
              builder: (context, v, _) => Align(
                alignment: Alignment.centerRight,
                child: Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Text(
                    counter(v.text.characters.length),
                    style: TextStyle(fontSize: 12, color: c.sub),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final c = G7Colors.of(context);
    final camBg = c.dark ? const Color(0xFF2A2D33) : const Color(0xFFFFFFFF);
    final camShadow = c.dark
        ? const Color(0x66000000)
        : const Color(0x2917181C);
    return DemoFrame(
      background: c.bg,
      children: [
        Positioned.fill(
          child: SingleChildScrollView(
            padding: const EdgeInsets.only(bottom: 130),
            keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const G7Header(title: '프로필 수정', fallback: 'NSettings.dc.html'),
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Center(
                    child: SizedBox(
                      width: 104,
                      height: 104,
                      child: Stack(
                        children: [
                          Container(
                            width: 104,
                            height: 104,
                            clipBehavior: Clip.antiAlias,
                            decoration: const BoxDecoration(
                              color: Color(0xFFD9DCE6),
                              shape: BoxShape.circle,
                            ),
                            child: DemoPhoto(
                              DemoImages.forBlob(
                                'b69c53f92919508dbffde40eedb1953c',
                              ),
                              x: 50,
                              y: 20,
                            ),
                          ),
                          Positioned(
                            right: 0,
                            bottom: 0,
                            child: Container(
                              width: 36,
                              height: 36,
                              alignment: Alignment.center,
                              decoration: BoxDecoration(
                                color: camBg,
                                shape: BoxShape.circle,
                                boxShadow: [
                                  BoxShadow(
                                    color: camShadow,
                                    offset: const Offset(0, 2),
                                    blurRadius: 8,
                                  ),
                                ],
                              ),
                              child: DemoSvg(
                                _cameraSvg,
                                color: c.text,
                                size: 18,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 20, 16, 0),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      _field(c, '활동명', _name),
                      const SizedBox(height: 10),
                      _regionTile(c),
                      // 전국이면 구·군을 물을 까닭이 없다(실제 앱 C1과 같다).
                      if (!_nationwide) ...[
                        const SizedBox(height: 10),
                        _field(
                          c,
                          '구·군 (선택)',
                          _sigungu,
                          hint: CreatorProfileText.sigunguHint,
                          maxLength: 20,
                        ),
                      ],
                      const SizedBox(height: 10),
                      _field(
                        c,
                        '소개',
                        _bio,
                        size: 15,
                        lines: 3,
                        height: 1.55,
                        maxLength: _bioMaxLength,
                        counter: CreatorProfileText.bioCounter,
                      ),
                      const SizedBox(height: 10),
                      _field(
                        c,
                        CreatorProfileText.blogLabel,
                        _blog,
                        hint: CreatorProfileText.blogHint,
                        maxLength: 200,
                      ),
                      const SizedBox(height: 10),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 18,
                          vertical: 14,
                        ),
                        decoration: BoxDecoration(
                          color: c.surface,
                          borderRadius: BorderRadius.circular(20),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              '잘 만드는 콘텐츠',
                              style: TextStyle(fontSize: 12, color: c.sub),
                            ),
                            const SizedBox(height: 8),
                            Wrap(
                              spacing: 12,
                              runSpacing: 4,
                              children: [
                                for (final t in const [
                                  '#데일리룩',
                                  '#액세서리',
                                  '#얼굴출연없음',
                                ])
                                  Text(
                                    t,
                                    style: TextStyle(
                                      fontSize: 15,
                                      fontWeight: FontWeight.w500,
                                      color: c.text,
                                    ),
                                  ),
                                Text(
                                  '+ 추가',
                                  style: TextStyle(
                                    fontSize: 15,
                                    fontWeight: FontWeight.w500,
                                    color: c.sub,
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 10),
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(child: _field(c, '희망 제작비', _fee)),
                          const SizedBox(width: 10),
                          Expanded(child: _field(c, '가능한 시작일', _date)),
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
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 32),
            child: GestureDetector(
              onTap: () => demoGo(context, 'NSettings.dc.html'),
              child: Container(
                height: 58,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: G7Colors.lime,
                  borderRadius: BorderRadius.circular(999),
                ),
                child: const Text(
                  '저장하기',
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                    color: G7Colors.onLime,
                  ),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

/// 시·도 고르기 시트(실제 앱 C1 `_SidoSheet`와 같은 구성·문구). 누르면 그 값으로 닫는다.
class _SidoSheet extends StatelessWidget {
  const _SidoSheet({required this.selected});

  final String? selected;

  static const _checkSvg =
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"></path></svg>';

  @override
  Widget build(BuildContext context) {
    final c = G7Colors.of(context);
    final bottom = MediaQuery.viewPaddingOf(context).bottom;
    Widget row(String label) => Semantics(
      container: true,
      button: true,
      selected: label == selected,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: () => Navigator.of(context).pop(label),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 56),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    label,
                    style: CoraTextStyles.bodyLarge.copyWith(color: c.text),
                  ),
                ),
                if (label == selected)
                  DemoSvg(_checkSvg, color: c.text, size: 18),
              ],
            ),
          ),
        ),
      ),
    );
    return Material(
      color: Colors.transparent,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(24, 28, 24, 8),
            child: Text(
              '활동 지역',
              style: CoraTextStyles.heading.copyWith(color: c.text),
            ),
          ),
          Expanded(
            child: ListView(
              key: const ValueKey('demo-edit-profile-sido-list'),
              padding: EdgeInsets.fromLTRB(8, 0, 8, bottom + 16),
              children: [
                // 맨 위에 두는 "상관없음". 고르면 시·도·구·군을 모두 비운다.
                row(CreatorProfileText.nationwideRow),
                for (final sido in sidoList) row(sido),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
