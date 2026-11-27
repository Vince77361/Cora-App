// 시연 안내: 네이버에서 내 가게 찾기(N1)
//
// - 서버를 부르는 시연 화면은 이 단계 하나다. 그것도 `GET /stores/me/naver-search`(찾기) 하나만 부른다.
//   "이 가게로 페이지 만들기"는 가게를 만들지 않고 A3 화면으로만 넘어간다. 나머지 시연 화면은 모두 목업이다.
// - 실제 검색으로 띄우기(로컬 NestJS 서버 `API_BASE_URL`이 떠 있어야 한다):
//     flutter run -t lib/main_demo.dart \
//       --dart-define-from-file=config/dev.json \
//       --dart-define-from-file=config/demo.json \
//       --dart-define=DEMO_LIVE_NAVER=on
//   · `config/demo.json`(DEMO_EMAIL·DEMO_PASSWORD, 소유자 계정 tester1)이 있으면 그 계정으로 로그인한다.
//   · 없으면 그 줄을 빼고, `DEMO_LIVE_NAVER=on`일 때 seed:dev 가게 계정 010-0000-0001로 로그인한다
//     (실제 앱 가짜 로그인과 같은 이메일·비밀번호). 어느 쪽이든 `signInWithPassword`만 쓰고 계정을 만들지 않는다.
//   · 로그인하는 계정은 가게(STORE) 역할이어야 한다. 아니면 서버가 403을 준다.
// - 정의값이 없으면(그냥 `flutter run -t lib/main_demo.dart`, 테스트) Supabase를 띄우지 않고 고정 후보
//   (한그릇 라멘 성수점·합정점)를 보인다.
// - 실제 검색을 켰는데 서버가 꺼져 있거나 닿지 않으면(로그인 실패, 10초 넘김, 5xx, 401·403, 429 포함) 실제 앱과
//   같은 문구 "네이버에 연결하지 못했어요. 잠시 뒤에 다시 해 주세요."(`StoreNaverSearchPage.unreachable`)가
//   버튼 위에 뜨고 입력은 그대로 남는다. 원래 오류는 보이지 않는다. 링크로 시작하기·직접 입력으로는 계속 갈 수 있다.

import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../../core/theme/cora_colors.dart';
import '../../../core/theme/cora_motion.dart';
import '../../../core/theme/cora_shapes.dart';
import '../../../core/theme/cora_text_styles.dart';
import '../../../core/ui/cora_pressable.dart';
import '../../../core/ui/cora_primary_button.dart';
import '../../store_onboarding/presentation/pages/store_naver_search_page.dart';
import '../../store_onboarding/presentation/widgets/store_icons.dart';
import '../../store_onboarding/presentation/widgets/store_text_box.dart';
import '../shared/demo_naver_search.dart';
import '../shared/demo_ui.dart';
import 'g5_common.dart';

/// 화면 문구. 실제 앱의 [StoreNaverSearchPage] 문구를 그대로 가져온다(설계 문서 2장·시안 N1~N3이 원본).
typedef _T = StoreNaverSearchPage;

/// N1 네이버에서 내 가게 찾기 (`NNaverSearch.dc.html`, 시연 전용 이름). 가게 등록 1/3.
///
/// 실제 앱의 [StoreNaverSearchPage]를 시연 모양으로 옮겼다. 찾기는 [demoNaverSearch]가 맡는다: 빌드 정의값이
/// 있으면 로컬 서버의 실제 네이버 검색이고, 없으면 고정 후보다. "이 가게로 페이지 만들기"는 가게를 만들지 않고
/// A3로 화면만 넘긴다(시연은 DB에 쓰지 않는다). 아래 두 줄 링크는 A2·F7로 간다.
class NaverSearchPage extends StatefulWidget {
  const NaverSearchPage({super.key});

  @override
  State<NaverSearchPage> createState() => _NaverSearchPageState();
}

enum _Mode { input, results, empty }

class _NaverSearchPageState extends State<NaverSearchPage> {
  // 결과를 보는 동안에도 입력을 남기려고 화면이 들고 있는다(다시 찾기로 돌아오면 그대로다).
  final _name = TextEditingController();
  final _area = TextEditingController();
  // 이름 칸에서 키보드의 `다음`을 누르면 동네 칸으로 옮겨 간다.
  final _areaFocus = FocusNode();

  /// 찾은 후보. null은 아직 찾지 않은 것(입력 화면), 빈 목록은 못 찾은 것(N3)이다.
  List<DemoNaverPlace>? _results;
  ({String name, String? area})? _lastQuery;
  String? _selectedKey;
  bool _searching = false;

  /// 찾기가 막혔을 때 버튼 위에 보이는 문구. 원래 오류는 보이지 않는다.
  String? _message;

  bool get _canSearch => _name.text.trim().isNotEmpty && !_searching;

  @override
  void dispose() {
    _name.dispose();
    _area.dispose();
    _areaFocus.dispose();
    super.dispose();
  }

  void _reset() {
    if (_searching) return;
    setState(() {
      _results = null;
      _selectedKey = null;
      _lastQuery = null;
      _message = null;
    });
  }

  void _back() {
    // 결과(N2·N3)는 같은 화면의 상태다. 뒤로는 찾기 전체가 아니라 입력 화면으로 돌아간다(실제 앱과 같다).
    if (_results != null) {
      _reset();
      return;
    }
    // 역할 고르기에서 `go`로 들어와 쌓인 화면이 없으면 역할을 다시 고를 수 있게 A1로 간다.
    demoBack(context, fallback: 'NRole.dc.html');
  }

  Future<void> _search() async {
    if (!_canSearch) return;
    FocusManager.instance.primaryFocus?.unfocus();
    final name = _name.text.trim();
    final area = _area.text.trim();
    final query = (name: name, area: area.isEmpty ? null : area);
    setState(() {
      _searching = true;
      _message = null;
    });
    try {
      final found = await demoNaverSearch.search(query.name, query.area);
      if (!mounted) return;
      setState(() {
        _searching = false;
        // 실제 서버도 최대 5곳만 준다. 가짜나 다른 서버가 더 줘도 화면은 같게 자른다.
        _results = found.take(5).toList();
        _selectedKey = null;
        _lastQuery = query;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _searching = false;
        _message = _messageFor(error);
      });
    }
  }

  /// 실패를 실제 앱 문구로 바꾼다. 실제 화면처럼 입력은 그대로 남는다.
  static String _messageFor(Object error) {
    final problem = error is DemoNaverSearchException ? error.problem : null;
    return switch (problem) {
      // 429도 실제 앱은 연결 실패와 같은 문구를 보인다(실제 뷰모델 `StoreNaverProblem.rateLimited`, 설계 4.5).
      DemoNaverSearchProblem.rateLimited => _T.unreachable,
      // 401·403은 시연 계정이 가게(STORE) 계정이 아니거나 토큰이 거절된 것이다. 시연을 보는 사람에게는 계정
      // 사정을 드러내지 않고 연결 실패 문구만 보인다(고칠 일은 시연 준비 쪽에 있다).
      DemoNaverSearchProblem.rejected => _T.unreachable,
      // 연결 실패·5xx·읽을 수 없는 응답, 그리고 알 수 없는 예외도 같은 문구다(원래 오류는 보이지 않는다).
      DemoNaverSearchProblem.unreachable || null => _T.unreachable,
    };
  }

  void _create() {
    demoStorePagePick.value = _results
        ?.where((p) => p.placeKey == _selectedKey)
        .firstOrNull;
    demoGo(context, 'NStorePage.dc.html');
  }

  void _pick(String key) {
    if (_searching) return;
    setState(() {
      _selectedKey = key;
      _message = null;
    });
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final pal = G5Palette.of(context);
    final results = _results;
    final mode = results == null
        ? _Mode.input
        : (results.isEmpty ? _Mode.empty : _Mode.results);
    final showingResults = mode == _Mode.results;
    // 홈 표시줄이 있는 기기는 그 높이를 따른다. 없는 기기는 캔버스 값이다(N2는 30, 나머지는 22).
    final bottom = math.max(
      showingResults ? 30.0 : 22.0,
      MediaQuery.viewPaddingOf(context).bottom,
    );
    return PopScope(
      // 결과가 있으면 밀어서 뒤로(시스템 뒤로)도 머리글 뒤로와 같이 입력 화면으로 돌아간다.
      canPop: results == null,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _reset();
      },
      child: DemoFrame(
        background: c.background,
        children: [
          Positioned.fill(
            child: GestureDetector(
              behavior: HitTestBehavior.translucent,
              onTap: () => FocusManager.instance.primaryFocus?.unfocus(),
              child: Column(
                children: [
                  // 머리글은 A2와 같은 시연 머리글이다(실제 앱 `CoraStepHeader`와 같은 64 줄·`1 / 3`·4px 막대).
                  G5Header(
                    pal: pal,
                    onBack: _back,
                    center: const SizedBox.shrink(),
                    right: '1 / 3',
                  ),
                  G5Progress(pal: pal, fraction: 0.33),
                  Expanded(
                    child: SingleChildScrollView(
                      // 화면이 바뀌면 맨 위에서 다시 시작한다.
                      key: ValueKey(mode),
                      keyboardDismissBehavior:
                          ScrollViewKeyboardDismissBehavior.onDrag,
                      padding: const EdgeInsets.only(bottom: 24),
                      child: switch (mode) {
                        _Mode.input => _InputBody(
                          name: _name,
                          area: _area,
                          areaFocus: _areaFocus,
                          enabled: !_searching,
                          // 이름이 비면 버튼이 꺼지도록 다시 그린다.
                          onName: (_) => setState(() => _message = null),
                          onArea: (_) => setState(() => _message = null),
                          onSearch: _canSearch ? _search : null,
                        ),
                        _Mode.results => _ResultsBody(
                          query: _lastQuery,
                          results: results!,
                          selectedKey: _selectedKey,
                          onRetry: _reset,
                          onPick: _pick,
                        ),
                        _Mode.empty => _EmptyBody(
                          query: _lastQuery,
                          onRetry: _reset,
                        ),
                      },
                    ),
                  ),
                  Padding(
                    padding: EdgeInsets.fromLTRB(16, 0, 16, bottom),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        if (_message != null)
                          Padding(
                            padding: const EdgeInsets.only(bottom: 12),
                            child: Semantics(
                              liveRegion: true,
                              child: Text(
                                _message!,
                                textAlign: TextAlign.center,
                                style: CoraTextStyles.meta.copyWith(
                                  color: c.text,
                                ),
                              ),
                            ),
                          ),
                        switch (mode) {
                          _Mode.input => _PillButton(
                            key: const ValueKey('demoNaver.primary'),
                            label: _searching
                                ? _T.searchingLabel
                                : _T.searchLabel,
                            onPressed: _canSearch ? _search : null,
                          ),
                          _Mode.empty => _PillButton(
                            key: const ValueKey('demoNaver.primary'),
                            label: _T.retryLabel,
                            onPressed: _reset,
                          ),
                          _Mode.results => _PillButton(
                            key: const ValueKey('demoNaver.primary'),
                            label: _T.createLabel,
                            // 시연은 가게를 만들지 않는다(쓰기 API 없음). 고른 뒤 A3 가게 페이지로 화면만 넘기고,
                            // A3가 고른 가게의 이름·업종·동네를 보이도록 후보를 한 번 넘긴다.
                            onPressed: _selectedKey == null ? null : _create,
                          ),
                        },
                        if (showingResults) ...[
                          // 캔버스 N2: 버튼 아래 12.6, 출처 글은 12 보조색 가운데.
                          const SizedBox(height: 12.6),
                          Text(
                            _T.sourceNote,
                            textAlign: TextAlign.center,
                            style: CoraTextStyles.fieldLabel.copyWith(
                              color: c.textSecondary,
                            ),
                          ),
                        ] else ...[
                          // 캔버스 N1·N3: 버튼 아래 13.7에서 두 줄 링크가 시작한다.
                          const SizedBox(height: 13.7),
                          _SubLinks(
                            onLinks: _searching
                                ? null
                                : () => demoGo(context, 'NStoreLink.dc.html'),
                            onManual: _searching
                                ? null
                                : () => demoGo(context, 'NStoreManual.dc.html'),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// 제목 줄(N1은 26/900). 캔버스의 `margin: 24px 20px 0`.
TextStyle _bigTitle(BuildContext context) => CoraTextStyles.title.copyWith(
  letterSpacing: -1.04,
  color: context.colors.text,
);

/// 결과 제목 줄(N2·N3은 22/900).
TextStyle _resultTitle(BuildContext context) =>
    CoraTextStyles.bodyLarge.copyWith(
      fontSize: 22,
      fontWeight: FontWeight.w900,
      letterSpacing: -0.66,
      color: context.colors.text,
    );

/// N1 입력 화면: 제목, 입력 두 칸, 안내 상자.
class _InputBody extends StatelessWidget {
  const _InputBody({
    required this.name,
    required this.area,
    required this.areaFocus,
    required this.enabled,
    required this.onName,
    required this.onArea,
    required this.onSearch,
  });

  final TextEditingController name;
  final TextEditingController area;
  final FocusNode areaFocus;
  final bool enabled;
  final ValueChanged<String> onName;
  final ValueChanged<String> onArea;
  final VoidCallback? onSearch;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 24, 20, 0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Semantics(
                header: true,
                child: Text(_T.title, style: _bigTitle(context)),
              ),
              const SizedBox(height: 8),
              Text(
                _T.subtitle,
                style: CoraTextStyles.bodySmall.copyWith(
                  height: 1.6,
                  color: c.textSecondary,
                ),
              ),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 24, 16, 0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 12,
            children: [
              _NaverField(
                fieldKey: const ValueKey('demoNaver.name'),
                label: _T.nameLabel,
                hint: _T.nameHint,
                controller: name,
                maxLength: 30,
                enabled: enabled,
                onChanged: onName,
                textInputAction: TextInputAction.next,
                onSubmitted: (_) => areaFocus.requestFocus(),
              ),
              _NaverField(
                fieldKey: const ValueKey('demoNaver.area'),
                label: _T.areaLabel,
                hint: _T.areaHint,
                controller: area,
                maxLength: 20,
                enabled: enabled,
                onChanged: onArea,
                focusNode: areaFocus,
                // 마지막 칸이라 키보드에서 바로 찾을 수 있다. 이름이 비었으면 아무 일도 하지 않는다.
                textInputAction: TextInputAction.search,
                onSubmitted: (_) => onSearch?.call(),
              ),
            ],
          ),
        ),
        const Padding(
          padding: EdgeInsets.fromLTRB(16, 20, 16, 0),
          child: _NoteBox(),
        ),
      ],
    );
  }
}

/// 입력 칸(N1): 위에 이름 12/500 보조색(좌우 4, 아래 6), 아래에 높이 56·모서리 16의 `surface` 칸
/// (안쪽 좌우 16, 값 16). 힌트는 보조색이다.
class _NaverField extends StatelessWidget {
  const _NaverField({
    required this.fieldKey,
    required this.label,
    required this.hint,
    required this.controller,
    required this.maxLength,
    required this.enabled,
    required this.onChanged,
    required this.textInputAction,
    required this.onSubmitted,
    this.focusNode,
  });

  final Key fieldKey;
  final String label;
  final String hint;
  final TextEditingController controller;
  final int maxLength;
  final bool enabled;
  final ValueChanged<String> onChanged;
  final TextInputAction textInputAction;
  final ValueChanged<String> onSubmitted;
  final FocusNode? focusNode;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    // 캔버스의 칸은 글자 굵기를 따로 주지 않아 400이다.
    final value = CoraTextStyles.bodyLarge.copyWith(
      fontWeight: FontWeight.w400,
      color: c.text,
    );
    return MergeSemantics(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(4, 0, 4, 6),
            child: Text(
              label,
              style: CoraTextStyles.caption.copyWith(color: c.textSecondary),
            ),
          ),
          DecoratedBox(
            decoration: BoxDecoration(
              color: c.surface,
              borderRadius: BorderRadius.circular(CoraRadius.md),
            ),
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 56),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: TextField(
                    key: fieldKey,
                    controller: controller,
                    focusNode: focusNode,
                    enabled: enabled,
                    onChanged: onChanged,
                    onSubmitted: onSubmitted,
                    maxLength: maxLength,
                    maxLines: 1,
                    textInputAction: textInputAction,
                    style: value,
                    cursorColor: c.text,
                    buildCounter:
                        (
                          context, {
                          required currentLength,
                          required isFocused,
                          maxLength,
                        }) => null,
                    decoration: storeFieldDecoration(
                      hint: hint,
                      hintStyle: value.copyWith(color: c.textSecondary),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// 안내 상자(N1): 모서리 16, `surface` 바탕, 안쪽 14/16. 앞에 20 크기 느낌표 동그라미(위 1), 글은 13에
/// 줄 높이 1.6 보조색.
class _NoteBox extends StatelessWidget {
  const _NoteBox();

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: BorderRadius.circular(CoraRadius.md),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: 10,
          children: [
            Padding(
              padding: const EdgeInsets.only(top: 1),
              child: StoreIcon(
                StoreIconPainter.noteInfo(c.textSecondary),
                size: 20,
              ),
            ),
            Expanded(
              child: Text(
                _T.note,
                style: CoraTextStyles.meta.copyWith(
                  height: 1.6,
                  color: c.textSecondary,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// 찾은 이름과 `다시 찾기`가 있는 위쪽 줄(N2·N3): 높이 48, 모서리 14의 `surface` 칸(돋보기 아이콘과
/// 이름·동네 15)과 오른쪽 알약 버튼.
class _SummaryRow extends StatelessWidget {
  const _SummaryRow({required this.query, required this.onRetry});

  final ({String name, String? area})? query;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final q = query;
    final text = q == null
        ? ''
        : (q.area == null ? q.name : '${q.name} · ${q.area}');
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
      child: Row(
        spacing: 8,
        children: [
          Expanded(
            child: DecoratedBox(
              decoration: BoxDecoration(
                color: c.surface,
                borderRadius: BorderRadius.circular(CoraRadius.sm),
              ),
              child: SizedBox(
                height: 48,
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 14),
                  child: Row(
                    spacing: 8,
                    children: [
                      StoreIcon(StoreIconPainter.search(c.text), size: 18),
                      Expanded(
                        child: Text(
                          text,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: CoraTextStyles.listLabel.copyWith(
                            color: c.text,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
          // 글자의 의미는 ExcludeSemantics가 지우니 이름은 label로 직접 준다.
          Semantics(
            container: true,
            button: true,
            label: _T.retryLabel,
            onTap: onRetry,
            child: ExcludeSemantics(
              child: CoraPressable(
                onTap: onRetry,
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    color: c.surface,
                    borderRadius: BorderRadius.circular(CoraRadius.pill),
                  ),
                  child: SizedBox(
                    height: 48,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 14),
                      child: Center(
                        widthFactor: 1,
                        child: Text(
                          _T.retryLabel,
                          maxLines: 1,
                          style: CoraTextStyles.label.copyWith(color: c.text),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// 공백·대소문자를 뺀 이름이 같은 후보가 가장 많은 묶음의 수. 2 이상이면 지점 안내 문구를 보인다
/// (실제 뷰모델 `StoreNaverSearchState.sameNameCount`와 같은 셈).
int _sameNameCount(List<DemoNaverPlace> found) {
  if (found.isEmpty) return 0;
  final counts = <String, int>{};
  for (final place in found) {
    final key = place.baseName.replaceAll(RegExp(r'\s+'), '').toLowerCase();
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts.values.reduce((a, b) => a > b ? a : b);
}

/// N2 결과 화면: 위쪽 줄, 제목·안내, 후보 목록.
class _ResultsBody extends StatelessWidget {
  const _ResultsBody({
    required this.query,
    required this.results,
    required this.selectedKey,
    required this.onRetry,
    required this.onPick,
  });

  final ({String name, String? area})? query;
  final List<DemoNaverPlace> results;
  final String? selectedKey;
  final VoidCallback onRetry;
  final ValueChanged<String> onPick;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final same = _sameNameCount(results);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _SummaryRow(query: query, onRetry: onRetry),
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 24, 20, 0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Semantics(
                header: true,
                child: Text(
                  _T.foundTitle(results.length),
                  style: _resultTitle(context),
                ),
              ),
              const SizedBox(height: 6),
              Text(
                same >= 2 ? _T.sameNameGuide(same) : _T.pickGuide,
                style: CoraTextStyles.bodySmall.copyWith(
                  height: 1.6,
                  color: c.textSecondary,
                ),
              ),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
          child: Semantics(
            label: _T.resultsLabel,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 8,
              children: [
                for (final place in results)
                  _ResultRow(
                    key: ValueKey('demoNaver.result.${place.placeKey}'),
                    place: place,
                    selected: place.placeKey == selectedKey,
                    onTap: () => onPick(place.placeKey),
                  ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

/// 후보 한 줄(N2 `result_row`): 모서리 18의 `surface` 줄, 안쪽 14/16, 앞에 22 크기 핀, 가운데에 이름(15/500)과
/// 지점 알약, 아래에 `업종 · 주소`(12, 줄 높이 1.45), 오른쪽에 26 크기 고르기 표시. 고른 줄은 글자색
/// 2px 테두리가 바깥으로 둘리고 표시가 라임 체크가 된다.
class _ResultRow extends StatelessWidget {
  const _ResultRow({
    super.key,
    required this.place,
    required this.selected,
    required this.onTap,
  });

  final DemoNaverPlace place;
  final bool selected;
  final VoidCallback onTap;

  /// 화면 읽기 프로그램용 한 줄(캔버스 `aria-label`): 이름 · 지점 · 업종 · 주소.
  String get _semanticLabel => [
    place.baseName,
    if (_hasText(place.branchLabel)) place.branchLabel!,
    if (_hasText(place.category)) place.category!,
    place.address,
  ].join(' ');

  static bool _hasText(String? text) => text != null && text.trim().isNotEmpty;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final line2 = _hasText(place.category)
        ? '${place.category} · ${place.address}'
        : place.address;
    final nameStyle = CoraTextStyles.buttonMedium.copyWith(color: c.text);
    return Semantics(
      container: true,
      inMutuallyExclusiveGroup: true,
      checked: selected,
      label: _semanticLabel,
      onTap: onTap,
      child: ExcludeSemantics(
        child: CoraPressable(
          onTap: onTap,
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: c.surface,
              borderRadius: BorderRadius.circular(CoraRadius.lg),
              boxShadow: selected
                  ? [BoxShadow(color: c.text, spreadRadius: 2)]
                  : null,
            ),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
              child: Row(
                spacing: 12,
                children: [
                  StoreIcon(StoreIconPainter.pin(c.textSecondary), size: 22),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text.rich(
                          TextSpan(
                            style: nameStyle,
                            children: [
                              TextSpan(text: place.baseName),
                              if (_hasText(place.branchLabel))
                                WidgetSpan(
                                  alignment: PlaceholderAlignment.baseline,
                                  baseline: TextBaseline.alphabetic,
                                  // 캔버스는 이름 옆에 6 띄우고 기준선보다 2 올린다(`vertical-align: 2px`).
                                  child: Padding(
                                    padding: const EdgeInsets.only(left: 6),
                                    child: Transform.translate(
                                      offset: const Offset(0, -2),
                                      child: _BranchChip(
                                        text: place.branchLabel!,
                                      ),
                                    ),
                                  ),
                                ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          line2,
                          style: CoraTextStyles.fieldLabel.copyWith(
                            height: 1.45,
                            color: c.textSecondary,
                          ),
                        ),
                      ],
                    ),
                  ),
                  _Mark(selected: selected),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// 이름 옆 지점 알약: 안쪽 2/8, 모서리 999, `pill-sel` 바탕, 11/500.
class _BranchChip extends StatelessWidget {
  const _BranchChip({required this.text});

  final String text;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: c.notifyTabSelected,
        borderRadius: BorderRadius.circular(CoraRadius.pill),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
        child: Text(
          text,
          style: CoraTextStyles.caption.copyWith(fontSize: 11, color: c.text),
        ),
      ),
    );
  }
}

/// 오른쪽 고르기 표시: 26 크기 동그라미. 고르면 라임 바탕에 16 크기 체크.
class _Mark extends StatelessWidget {
  const _Mark({required this.selected});

  final bool selected;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return SizedBox.square(
      dimension: 26,
      child: DecoratedBox(
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: selected ? c.accent : null,
          border: selected ? null : Border.all(color: c.line, width: 2),
        ),
        child: selected
            ? Center(
                child: StoreIcon(StoreIconPainter.check(c.onAccent), size: 16),
              )
            : null,
      ),
    );
  }
}

/// N3 결과 없음: 위쪽 줄, 가운데 72 크기 동그라미 돋보기와 제목·설명.
class _EmptyBody extends StatelessWidget {
  const _EmptyBody({required this.query, required this.onRetry});

  final ({String name, String? area})? query;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _SummaryRow(query: query, onRetry: onRetry),
        Padding(
          padding: const EdgeInsets.fromLTRB(32, 96, 32, 0),
          child: Column(
            children: [
              ExcludeSemantics(
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    color: c.surface,
                    shape: BoxShape.circle,
                  ),
                  child: SizedBox.square(
                    dimension: 72,
                    child: Center(
                      child: StoreIcon(
                        StoreIconPainter.search(c.textSecondary),
                        size: 32,
                      ),
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 20),
              Semantics(
                header: true,
                child: Text(
                  _T.emptyTitle,
                  textAlign: TextAlign.center,
                  style: _resultTitle(context),
                ),
              ),
              const SizedBox(height: 8),
              Text(
                _T.emptyBody,
                textAlign: TextAlign.center,
                style: CoraTextStyles.bodySmall.copyWith(
                  height: 1.65,
                  color: c.textSecondary,
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

/// 맨 아래 두 줄 링크(N1·N3 `sublinks`): 가운데에 18 간격, 각각 안쪽 10/4, 14/500, 밑줄.
class _SubLinks extends StatelessWidget {
  const _SubLinks({required this.onLinks, required this.onManual});

  final VoidCallback? onLinks;
  final VoidCallback? onManual;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final style = CoraTextStyles.buttonMedium.copyWith(
      fontSize: 14,
      color: c.text,
      decoration: TextDecoration.underline,
      decorationColor: c.text,
    );
    // 글자의 의미는 ExcludeSemantics가 지우니 이름은 label로 직접 준다.
    Widget link(String label, VoidCallback? onTap) => Semantics(
      container: true,
      button: true,
      label: label,
      onTap: onTap,
      child: ExcludeSemantics(
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 10),
            child: Text(label, style: style),
          ),
        ),
      ),
    );
    return Wrap(
      alignment: WrapAlignment.center,
      spacing: 18,
      children: [link(_T.linksLabel, onLinks), link(_T.manualLabel, onManual)],
    );
  }
}

/// 맨 아래 알약 버튼(N1~N3 `cta`): 높이 58, 켜지면 라임(`accent`/`onAccent`), 꺼지면 `subtle` 바탕에 보조색
/// 글자. 글자는 두 경우 모두 16/700이다.
class _PillButton extends StatelessWidget {
  const _PillButton({super.key, required this.label, required this.onPressed});

  final String label;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final enabled = onPressed != null;
    return Semantics(
      container: true,
      button: true,
      enabled: enabled,
      onTap: onPressed,
      child: CoraPressable(
        onTap: onPressed,
        child: TweenAnimationBuilder<double>(
          tween: Tween(end: enabled ? 1 : 0),
          duration: CoraMotion.resolve(context, CoraMotion.stateDuration),
          curve: CoraMotion.standardCurve,
          builder: (context, t, _) {
            final background = Color.lerp(c.subtleAction, c.accent, t)!;
            final foreground = Color.lerp(c.textSecondary, c.onAccent, t)!;
            return SizedBox(
              height: CoraPrimaryButton.height,
              width: double.infinity,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  color: background,
                  borderRadius: BorderRadius.circular(CoraRadius.pill),
                ),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 24),
                  child: Center(
                    child: Text(
                      label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      textAlign: TextAlign.center,
                      style: CoraTextStyles.button.copyWith(color: foreground),
                    ),
                  ),
                ),
              ),
            );
          },
        ),
      ),
    );
  }
}
