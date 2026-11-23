import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/navigation/app_routes.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_motion.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_pressable.dart';
import '../../../../core/ui/cora_primary_button.dart';
import '../../../../core/ui/cora_step_header.dart';
import '../../domain/naver_place.dart';
import '../viewmodels/store_links_view_model.dart';
import '../viewmodels/store_naver_search_view_model.dart';
import '../widgets/store_icons.dart';
import '../widgets/store_text_box.dart';
import 'store_manual_page.dart';

/// 네이버에서 내 가게 찾기(N1Search·N2Results·N3Empty·N4Taken / DarkN1Search…), 등록 1/3.
///
/// 가게가 없는 사장님의 첫 화면이다. 가게 이름(과 동네)으로 찾으면 후보(최대 5곳)가 나오고, 하나를
/// 골라 가게 페이지를 만든다. 한 곳도 없으면 N3, 다른 계정이 이미 공개한 가게면 N4 시트가 뜬다.
/// 아래 두 줄 링크는 링크로 시작하기(A2)와 직접 입력(F7)으로 간다.
class StoreNaverSearchPage extends ConsumerStatefulWidget {
  const StoreNaverSearchPage({super.key});

  // 아래 문구는 모두 시안(N1~N4)의 점선 밑줄 문구다. 설계 문서 2장이 원본이다.
  static const title = '네이버에서 내 가게를 찾아요.';
  static const subtitle = '가게 이름을 넣으면 네이버 지도에 있는 정보로 가게 페이지를 만들어 드려요.';
  static const nameLabel = '가게 이름';
  static const areaLabel = '동네 · 선택';
  static const nameHint = '예) 한그릇 라멘';
  static const areaHint = '예) 성수동';
  static const note =
      '가져오는 건 가게 이름·업종·주소예요. 사진, 메뉴, 영업시간은 네이버에서 가져올 수 없어서 다음 화면에서 직접 채워 주세요. 공개된 정보만 사용해요.';
  static const searchLabel = '네이버에서 찾기';
  static const searchingLabel = '찾는 중이에요';
  static const retryLabel = '다시 찾기';
  static const linksLabel = '링크로 시작하기';
  static const manualLabel = '직접 입력';
  static const createLabel = '이 가게로 페이지 만들기';
  static const creatingLabel = '가게 페이지를 만드는 중이에요';
  static const sourceNote = '네이버 지도 정보예요.';
  static const pickGuide = '내 가게를 골라 주세요.';
  static const resultsLabel = '찾은 가게';
  static const emptyTitle = '찾지 못했어요.';
  static const emptyBody =
      '동네를 함께 넣으면 더 잘 찾아요. 네이버 지도에 없는 가게는 링크나 직접 입력으로 시작할 수 있어요.';
  static const takenLabel = '이미 등록된 가게';
  static const takenTitle = '이미 Cora에 등록된 가게예요.';
  static const takenBody = '같은 가게가 다른 계정으로 먼저 등록돼 있어요. 내 가게가 맞다면 문의해 주세요.';
  static const closeLabel = '닫기';

  /// 캔버스에 없는 상태의 문구(설계 4.5와 기존 앱 문구).
  static const unreachable = '네이버에 연결하지 못했어요. 잠시 뒤에 다시 해 주세요.';
  static const notFound = '가게를 다시 찾아 주세요.';

  static String foundTitle(int count) => '$count곳을 찾았어요';
  static String sameNameGuide(int count) =>
      '같은 이름의 가게가 $count곳 있어요. 내 가게를 골라 주세요.';

  @override
  ConsumerState<StoreNaverSearchPage> createState() =>
      _StoreNaverSearchPageState();
}

enum _Mode { input, results, empty }

class _StoreNaverSearchPageState extends ConsumerState<StoreNaverSearchPage> {
  // 결과를 보는 동안에도 입력을 남기려고 화면이 들고 있는다(다시 찾기로 돌아오면 그대로다).
  final _name = TextEditingController();
  final _area = TextEditingController();
  // 이름 칸에서 키보드의 `다음`을 누르면 동네 칸으로 옮겨 간다.
  final _areaFocus = FocusNode();

  @override
  void dispose() {
    _name.dispose();
    _area.dispose();
    _areaFocus.dispose();
    super.dispose();
  }

  void _back() {
    final state = ref.read(storeNaverSearchViewModelProvider).value;
    // 만드는 중에는 떠나지 않는다(서버는 가게를 만드는데 화면만 없어지면 다음 진입이 말없이 A3가 된다).
    if (state?.creating ?? false) return;
    // 결과(N2·N3)는 같은 라우트의 상태다. 뒤로는 찾기 전체가 아니라 입력 화면으로 돌아간다.
    if (state?.results != null) {
      ref.read(storeNaverSearchViewModelProvider.notifier).reset();
      return;
    }
    if (context.canPop()) {
      context.pop();
    } else {
      // 첫 화면으로 들어왔으면 쌓인 화면이 없다. 역할을 다시 고를 수 있게 A1로 간다.
      context.go(AppRoutes.role);
    }
  }

  void _openLinks() =>
      context.push(AppRoutes.storeOnboardingLinks, extra: AppRoutes.stacked);

  void _openManual() => context.push(
    AppRoutes.storeOnboardingManual,
    extra: const StoreManualArgs(),
  );

  Future<void> _search() async {
    FocusManager.instance.primaryFocus?.unfocus();
    await ref.read(storeNaverSearchViewModelProvider.notifier).search();
  }

  Future<void> _create() async {
    FocusManager.instance.primaryFocus?.unfocus();
    final vm = ref.read(storeNaverSearchViewModelProvider.notifier);
    final created = await vm.create();
    if (!mounted) return;
    if (created) {
      context.push(AppRoutes.storeOnboardingPage, extra: AppRoutes.stacked);
      return;
    }
    final problem = ref.read(storeNaverSearchViewModelProvider).value?.problem;
    if (problem == StoreNaverProblem.placeTaken) {
      await _showTakenSheet(context);
      // 시트를 닫으면 안내를 지워 다시 눌렀을 때 같은 시트가 열린다.
      if (mounted) vm.clearProblem();
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final state = ref.watch(storeNaverSearchViewModelProvider).value;
    final vm = ref.read(storeNaverSearchViewModelProvider.notifier);
    final s = state ?? const StoreNaverSearchState();
    final mode = s.results == null
        ? _Mode.input
        : (s.isEmpty ? _Mode.empty : _Mode.results);
    final results = mode == _Mode.results;
    final busy = s.creating || s.searching;
    // 홈 표시줄이 있는 기기는 그 높이를 따른다. 없는 기기는 캔버스 값이다(N2는 30, 나머지는 22).
    final bottom = math.max(
      results ? 30.0 : 22.0,
      MediaQuery.viewPaddingOf(context).bottom,
    );
    final message = switch (s.problem) {
      StoreNaverProblem.unreachable ||
      StoreNaverProblem.rateLimited => StoreNaverSearchPage.unreachable,
      StoreNaverProblem.notFound => StoreNaverSearchPage.notFound,
      StoreNaverProblem.alreadyPublished =>
        StoreLinksViewModel.alreadyPublished,
      StoreNaverProblem.failed => StoreManualPage.createFailed,
      _ => null,
    };
    return PopScope(
      // 결과가 있거나 만드는 중이면 시스템 뒤로(안드로이드)도 머리글 뒤로와 같이 [_back]이 맡는다.
      canPop: s.results == null && !s.creating,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _back();
      },
      child: Scaffold(
        body: SafeArea(
          bottom: false,
          child: GestureDetector(
            behavior: HitTestBehavior.translucent,
            onTap: () => FocusManager.instance.primaryFocus?.unfocus(),
            child: Column(
              children: [
                CoraStepHeader(
                  pageLabel: '가게 등록',
                  step: 1,
                  total: 3,
                  onBack: _back,
                ),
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
                        enabled: !s.searching,
                        onName: vm.setName,
                        onArea: vm.setArea,
                        onSearch: s.canSearch ? _search : null,
                      ),
                      _Mode.results => _ResultsBody(
                        state: s,
                        // 만드는 중에는 다시 찾거나 다른 후보를 고를 수 없다(뷰모델도 같이 막는다).
                        onRetry: busy ? null : vm.reset,
                        onPick: busy ? null : vm.select,
                      ),
                      _Mode.empty => _EmptyBody(
                        state: s,
                        onRetry: busy ? null : vm.reset,
                      ),
                    },
                  ),
                ),
                Padding(
                  padding: EdgeInsets.fromLTRB(16, 0, 16, bottom),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      if (message != null)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 12),
                          child: Semantics(
                            liveRegion: true,
                            child: Text(
                              message,
                              textAlign: TextAlign.center,
                              style: CoraTextStyles.meta.copyWith(
                                color: c.text,
                              ),
                            ),
                          ),
                        ),
                      switch (mode) {
                        _Mode.input => _PillButton(
                          key: const ValueKey('storeNaver.primary'),
                          label: s.searching
                              ? StoreNaverSearchPage.searchingLabel
                              : StoreNaverSearchPage.searchLabel,
                          onPressed: s.canSearch ? _search : null,
                        ),
                        _Mode.empty => _PillButton(
                          key: const ValueKey('storeNaver.primary'),
                          label: StoreNaverSearchPage.retryLabel,
                          onPressed: busy ? null : vm.reset,
                        ),
                        _Mode.results => _PillButton(
                          key: const ValueKey('storeNaver.primary'),
                          label: s.creating
                              ? StoreNaverSearchPage.creatingLabel
                              : StoreNaverSearchPage.createLabel,
                          onPressed: s.canCreate ? _create : null,
                        ),
                      },
                      if (results) ...[
                        // 캔버스 N2: 버튼 아래 12.6, 출처 글은 12 보조색 가운데.
                        const SizedBox(height: 12.6),
                        Text(
                          StoreNaverSearchPage.sourceNote,
                          textAlign: TextAlign.center,
                          style: CoraTextStyles.fieldLabel.copyWith(
                            color: c.textSecondary,
                          ),
                        ),
                      ] else ...[
                        // 캔버스 N1·N3: 버튼 아래 13.7에서 두 줄 링크가 시작한다.
                        const SizedBox(height: 13.7),
                        _SubLinks(
                          onLinks: s.searching ? null : _openLinks,
                          onManual: s.searching ? null : _openManual,
                        ),
                      ],
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// 제목·설명 줄(N1은 26/900, N2·N3은 22/900). 캔버스의 `margin: 24px 20px 0`.
TextStyle _bigTitle(BuildContext context) => CoraTextStyles.title.copyWith(
  letterSpacing: -1.04,
  color: context.colors.text,
);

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

  /// 동네 칸에서 키보드의 `찾기`를 눌렀을 때. 찾을 수 없는 상태(이름이 비었거나 찾는 중)면 null이다.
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
                child: Text(
                  StoreNaverSearchPage.title,
                  style: _bigTitle(context),
                ),
              ),
              const SizedBox(height: 8),
              Text(
                StoreNaverSearchPage.subtitle,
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
                fieldKey: const ValueKey('storeNaver.name'),
                label: StoreNaverSearchPage.nameLabel,
                hint: StoreNaverSearchPage.nameHint,
                controller: name,
                maxLength: 30,
                enabled: enabled,
                onChanged: onName,
                textInputAction: TextInputAction.next,
                onSubmitted: (_) => areaFocus.requestFocus(),
              ),
              _NaverField(
                fieldKey: const ValueKey('storeNaver.area'),
                label: StoreNaverSearchPage.areaLabel,
                hint: StoreNaverSearchPage.areaHint,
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
                StoreNaverSearchPage.note,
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

/// 찾은 이름과 `다시 찾기`가 있는 위쪽 줄(N2·N3·N4): 높이 48, 모서리 14의 `surface` 칸(돋보기 아이콘과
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
            label: StoreNaverSearchPage.retryLabel,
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
                          StoreNaverSearchPage.retryLabel,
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

/// N2 결과 화면: 위쪽 줄, 제목·안내, 후보 목록.
class _ResultsBody extends StatelessWidget {
  const _ResultsBody({
    required this.state,
    required this.onRetry,
    required this.onPick,
  });

  final StoreNaverSearchState state;
  final VoidCallback? onRetry;
  final ValueChanged<String>? onPick;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final results = state.results!;
    final same = state.sameNameCount;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _SummaryRow(query: state.lastQuery, onRetry: onRetry),
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 24, 20, 0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Semantics(
                header: true,
                child: Text(
                  StoreNaverSearchPage.foundTitle(results.length),
                  style: _resultTitle(context),
                ),
              ),
              const SizedBox(height: 6),
              Text(
                same >= 2
                    ? StoreNaverSearchPage.sameNameGuide(same)
                    : StoreNaverSearchPage.pickGuide,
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
            label: StoreNaverSearchPage.resultsLabel,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 8,
              children: [
                for (final place in results)
                  _ResultRow(
                    key: ValueKey('storeNaver.result.${place.placeKey}'),
                    place: place,
                    selected: place.placeKey == state.selectedKey,
                    onTap: onPick == null
                        ? null
                        : () => onPick!(place.placeKey),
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
/// 2px 테두리가 바깥으로 둘리고 표시가 라임 체크가 된다. 안 고른 줄의 표시는 `line` 색 2px 빈 동그라미다.
class _ResultRow extends StatelessWidget {
  const _ResultRow({
    super.key,
    required this.place,
    required this.selected,
    required this.onTap,
  });

  final NaverPlace place;
  final bool selected;
  final VoidCallback? onTap;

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
  const _EmptyBody({required this.state, required this.onRetry});

  final StoreNaverSearchState state;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _SummaryRow(query: state.lastQuery, onRetry: onRetry),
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
                  StoreNaverSearchPage.emptyTitle,
                  textAlign: TextAlign.center,
                  style: _resultTitle(context),
                ),
              ),
              const SizedBox(height: 8),
              Text(
                StoreNaverSearchPage.emptyBody,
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
      children: [
        link(StoreNaverSearchPage.linksLabel, onLinks),
        link(StoreNaverSearchPage.manualLabel, onManual),
      ],
    );
  }
}

/// 맨 아래 알약 버튼(N1~N3 `cta`): 높이 58, 켜지면 라임(`accent`/`onAccent`), 꺼지면 `subtle` 바탕에 보조색
/// 글자. 글자는 두 경우 모두 16/700이다. `CoraPrimaryButton`의 꺼진 모양은 `surface` 바탕에 500이라 다르다.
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

/// N4 이미 등록된 가게 시트. 어둡게 덮은 뒤 화면 위로 올라온다.
Future<void> _showTakenSheet(BuildContext context) {
  final c = context.colors;
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    // 바탕은 시트 안에서 칠한다. 시트가 열린 채 밝기가 바뀌어도 따라가게 한다.
    backgroundColor: Colors.transparent,
    // 캔버스 `.dim`은 rgba(15,16,18,.45)다. 앱의 덮개 토큰(`scrim`)에 같은 알파를 준다.
    barrierColor: c.scrim.withValues(alpha: 0.45),
    elevation: 0,
    showDragHandle: false,
    builder: (context) => DecoratedBox(
      decoration: BoxDecoration(
        color: context.colors.background,
        borderRadius: const BorderRadius.vertical(
          top: Radius.circular(CoraRadius.xxl),
        ),
      ),
      child: const _TakenSheet(),
    ),
  );
}

/// 시트(N4 `.sheet`): 위 모서리 28, 맨 위에 40 x 5 손잡이(위 12), 안쪽 20/24에 제목 20/900, 설명 14(줄 높이
/// 1.65 보조색), 위 20에 라임 `닫기` 버튼, 아래 28.
class _TakenSheet extends StatelessWidget {
  const _TakenSheet();

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final bottom = math.max(28.0, MediaQuery.viewPaddingOf(context).bottom);
    return Semantics(
      scopesRoute: true,
      explicitChildNodes: true,
      namesRoute: true,
      label: StoreNaverSearchPage.takenLabel,
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const SizedBox(height: 12),
            Center(
              child: SizedBox(
                width: 40,
                height: 5,
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    color: c.line,
                    borderRadius: BorderRadius.circular(3),
                  ),
                ),
              ),
            ),
            Padding(
              padding: EdgeInsets.fromLTRB(24, 20, 24, bottom),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Semantics(
                    header: true,
                    child: Text(
                      StoreNaverSearchPage.takenTitle,
                      style: CoraTextStyles.bodyLarge.copyWith(
                        fontSize: 20,
                        fontWeight: FontWeight.w900,
                        letterSpacing: -0.6,
                        color: c.text,
                      ),
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    StoreNaverSearchPage.takenBody,
                    style: CoraTextStyles.bodySmall.copyWith(
                      height: 1.65,
                      color: c.textSecondary,
                    ),
                  ),
                  const SizedBox(height: 20),
                  CoraPrimaryButton(
                    label: StoreNaverSearchPage.closeLabel,
                    look: CoraPrimaryButtonLook.accent,
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
