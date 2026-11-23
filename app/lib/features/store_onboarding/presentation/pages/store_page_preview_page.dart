import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/navigation/app_routes.dart';
import '../../../../core/share/share_launcher.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_info_tile.dart';
import '../../../../core/ui/cora_network_photo.dart';
import '../../../../core/ui/cora_pressable.dart';
import '../../../../core/ui/cora_primary_button.dart';
import '../../../../core/ui/cora_secondary_button.dart';
import '../../../../core/ui/cora_step_header.dart';
import '../../domain/my_store.dart';
import '../../domain/store_page_copy.dart';
import '../../domain/store_repository.dart';
import '../viewmodels/my_store_view_model.dart';
import '../viewmodels/store_edit_view_model.dart' show StoreTextField;
import '../widgets/naver_filled_tag.dart';
import '../widgets/store_icons.dart';
import '../widgets/tags_edit_sheet.dart';
import 'store_edit_page.dart';

/// A3 자동 생성된 가게 페이지(NStorePage / DarkNStorePage), 등록 2/3.
///
/// 링크나 직접 입력으로 만든 가게를 크리에이터에게 보이는 모양으로 보여 준다. 항목을 누르면 그 항목을
/// 고치고, 소개 상자를 누르면 꼬리표·자주 한 말·모집 한 줄을 고친다. 아래 두 버튼은 `AI로 직접 제작`
/// (A4)과 `크리에이터 모집`(모집 조건 1단계)이다. 가게 이름이나 시·도가 없으면 두 버튼이 그 안내를
/// 보이고 고치는 화면을 연다. [onboarding]이 false이면 등록이 끝난 뒤 사장님 홈에서 연 `가게 페이지`라
/// 단계 머리글(`2 / 3`·진행 막대)이 없다.
class StorePagePreviewPage extends ConsumerStatefulWidget {
  const StorePagePreviewPage({super.key, this.onboarding = true});

  final bool onboarding;

  static const autoFilledChip = '링크에서 자동으로 만들었어요';
  static const naverFilledChip = '네이버에서 가져왔어요';
  static const photoPrompt = '사진을 올려 주세요';
  static const addressLabel = '주소';
  static const naverNotice = '네이버 지도에서 가져온 칸에는 ‘네이버’ 표시가 붙어요. 고치면 표시가 사라져요.';
  static const publicPage = '· 공개 페이지';
  static const share = '공유';
  static const introTitle = '이런 가게가 맞나요? · 탭해서 고치기';
  static const fixIntro = '고치기';
  static const makeWithAi = 'AI로 직접 제작';
  static const recruit = '크리에이터 모집';
  static const nameMissing = '가게 이름을 넣어 주세요.';
  static const regionMissing = '가게 지역을 골라 주세요.';
  static const saveFailed = '저장하지 못했어요. 다시 시도해 주세요.';

  @override
  ConsumerState<StorePagePreviewPage> createState() =>
      _StorePagePreviewPageState();
}

enum _Next { ai, recruit }

class _StorePagePreviewPageState extends ConsumerState<StorePagePreviewPage> {
  bool _advancing = false;
  bool _failed = false;

  /// 이름이나 지역이 없는 채로 버튼을 눌렀다. 채우면 안내가 사라진다.
  bool _pressedIncomplete = false;

  void _back() {
    if (context.canPop()) {
      context.pop();
    } else {
      // 등록 중에 앱을 다시 켜 이 화면으로 들어오면 쌓인 화면이 없다. 등록의 첫 화면은 네이버에서
      // 찾기(N1)이고 링크 입력(A2)은 그 아래 링크로 가는 길이라, N1로 돌아간다.
      context.go(
        widget.onboarding ? AppRoutes.storeOnboardingSearch : AppRoutes.store,
      );
    }
  }

  void _edit([StoreTextField? field]) {
    context.push(
      AppRoutes.storeOnboardingEdit,
      extra: StoreEditArgs(focusField: field),
    );
  }

  /// 공개된 가게의 주소만 공유한다(등록 중에는 아직 열리지 않는 주소다).
  Future<void> _share(MyStore store) async {
    final url = store.publicUrl;
    if (url == null || !store.isPublished) return;
    try {
      await ref.read(shareLauncherProvider).shareText('https://$url');
    } on Exception {
      // 공유 창을 못 열어도 화면에는 영향이 없다. 다시 누르면 된다.
    }
  }

  Future<void> _go(MyStore store, _Next next) async {
    if (!store.hasName || !store.hasRegion) {
      setState(() => _pressedIncomplete = true);
      _edit();
      return;
    }
    // 공개된 가게는 등록 단계가 이미 끝났다.
    final step = next == _Next.ai
        ? StoreOnboardingStep.drafts
        : StoreOnboardingStep.terms;
    if (!store.isPublished) {
      setState(() {
        _advancing = true;
        _failed = false;
      });
      try {
        await ref.read(myStoreViewModelProvider.notifier).advance(step);
      } on StoreFailure {
        if (mounted) {
          setState(() {
            _advancing = false;
            _failed = true;
          });
        }
        return;
      }
      if (!mounted) return;
      setState(() => _advancing = false);
    }
    switch (next) {
      case _Next.ai:
        widget.onboarding
            ? context.push(
                AppRoutes.storeOnboardingDrafts,
                extra: AppRoutes.stacked,
              )
            : context.push(AppRoutes.storeDrafts);
      case _Next.recruit:
        context.push(AppRoutes.storeOnboardingTerms, extra: AppRoutes.stacked);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final store = ref.watch(myStoreViewModelProvider).value;
    final bottom = math.max(32.0, MediaQuery.viewPaddingOf(context).bottom);
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: store == null
            ? const SizedBox.expand()
            : Column(
                children: [
                  CoraStepHeader(
                    pageLabel: widget.onboarding ? '가게 등록' : '가게 페이지',
                    step: 2,
                    total: 3,
                    showProgress: widget.onboarding,
                    onBack: _back,
                  ),
                  Expanded(
                    child: SingleChildScrollView(
                      padding: const EdgeInsets.only(bottom: 24),
                      child: _Content(
                        store: store,
                        onEditField: _edit,
                        onPickPhoto: _edit,
                        onEditIntro: () => showTagsEditSheet(context),
                        onShare: () => _share(store),
                      ),
                    ),
                  ),
                  Padding(
                    padding: EdgeInsets.fromLTRB(16, 0, 16, bottom),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        _warning(store, c),
                        // 세로로 쌓는다(M19G5): 위 `크리에이터 모집`, 아래 `AI로 직접 제작`.
                        Column(
                          spacing: 8,
                          children: [
                            CoraPrimaryButton(
                              label: StorePagePreviewPage.recruit,
                              look: CoraPrimaryButtonLook.accent,
                              onPressed: _advancing
                                  ? null
                                  : () => _go(store, _Next.recruit),
                            ),
                            CoraSecondaryButton(
                              label: StorePagePreviewPage.makeWithAi,
                              tone: CoraSecondaryTone.subtle,
                              buttonHeight: 52,
                              onPressed: _advancing
                                  ? null
                                  : () => _go(store, _Next.ai),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              ),
      ),
    );
  }

  /// 다음으로 갈 수 없는 이유를 버튼 위에 한 줄로 알린다.
  Widget _warning(MyStore store, CoraColors c) {
    final text = _failed
        ? StorePagePreviewPage.saveFailed
        : !_pressedIncomplete
        ? null
        : !store.hasName
        ? StorePagePreviewPage.nameMissing
        : !store.hasRegion
        ? StorePagePreviewPage.regionMissing
        : null;
    if (text == null) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Semantics(
        liveRegion: true,
        child: Text(
          text,
          textAlign: TextAlign.center,
          style: CoraTextStyles.meta.copyWith(color: c.text),
        ),
      ),
    );
  }
}

class _Content extends StatelessWidget {
  const _Content({
    required this.store,
    required this.onEditField,
    required this.onPickPhoto,
    required this.onEditIntro,
    required this.onShare,
  });

  final MyStore store;
  final void Function(StoreTextField field) onEditField;

  /// 사진이 없을 때 사진 자리를 누르면 사진을 올리는 고치기 화면을 연다.
  final VoidCallback onPickPhoto;
  final VoidCallback onEditIntro;
  final VoidCallback onShare;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final url = store.publicUrl;
    final address = (store.address ?? '').trim();
    final naverFilled = store.naverFilledFields;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 0),
          child: _Cover(
            store: store,
            // 주소 칸과 안내 글이 더해지는 N5는 표지를 232로 줄인다(그 밖은 256).
            height: address.isEmpty ? 256 : 232,
            onPickPhoto: onPickPhoto,
          ),
        ),
        if (url != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
            child: _AddressRow(
              url: url,
              shareEnabled: store.isPublished,
              onShare: onShare,
            ),
          ),
        if (address.isNotEmpty)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
            child: _PlaceRow(
              address: address,
              fromNaver: naverFilled.contains('address'),
              onTap: () => onEditField(StoreTextField.address),
            ),
          ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
          child: _Grid(store: store, onEdit: onEditField),
        ),
        if (naverFilled.isNotEmpty)
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 10, 20, 0),
            child: Text(
              StorePagePreviewPage.naverNotice,
              style: CoraTextStyles.legal.copyWith(color: c.textSecondary),
            ),
          ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
          // 아래 글은 ExcludeSemantics로 가리므로 읽히도록 제목과 내용을 이 노드에 준다.
          child: Semantics(
            container: true,
            button: true,
            label: StorePagePreviewPage.introTitle,
            value: StorePageCopy.introLine(store),
            onTap: onEditIntro,
            child: ExcludeSemantics(
              child: CoraPressable(
                onTap: onEditIntro,
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    color: c.surface,
                    borderRadius: BorderRadius.circular(CoraRadius.field),
                  ),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 14,
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Flexible(
                              child: Text(
                                StorePagePreviewPage.introTitle,
                                style: CoraTextStyles.caption.copyWith(
                                  color: c.text,
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            _SoftButton(
                              label: StorePagePreviewPage.fixIntro,
                              onTap: onEditIntro,
                            ),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Text(
                          StorePageCopy.introLine(store),
                          style: CoraTextStyles.body.copyWith(
                            height: 1.55,
                            color: c.text,
                          ),
                        ),
                      ],
                    ),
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

/// 공개 주소 줄(NStorePage): 모서리 16, `surface` 바탕, 안쪽 10/14, 13. 왼쪽에 `주소 · 공개 페이지`
/// (뒤쪽 보조색), 오른쪽에 `공유`(500). 공유는 공개된 뒤에만 켜지고 등록 중에는 흐리다.
class _AddressRow extends StatelessWidget {
  const _AddressRow({
    required this.url,
    required this.shareEnabled,
    required this.onShare,
  });

  final String url;
  final bool shareEnabled;
  final VoidCallback onShare;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final base = CoraTextStyles.label.copyWith(
      fontWeight: FontWeight.w400,
      color: c.text,
    );
    return DecoratedBox(
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: BorderRadius.circular(CoraRadius.md),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Expanded(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(14, 10, 8, 10),
              child: Text.rich(
                TextSpan(
                  text: '$url ',
                  style: base,
                  children: [
                    TextSpan(
                      text: StorePagePreviewPage.publicPage,
                      style: base.copyWith(color: c.textSecondary),
                    ),
                  ],
                ),
              ),
            ),
          ),
          Semantics(
            container: true,
            button: true,
            enabled: shareEnabled,
            label: StorePagePreviewPage.share,
            onTap: shareEnabled ? onShare : null,
            child: ExcludeSemantics(
              child: CoraPressable(
                onTap: shareEnabled ? onShare : null,
                child: Opacity(
                  opacity: shareEnabled ? 1 : 0.3,
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(8, 10, 14, 10),
                    child: Text(
                      StorePagePreviewPage.share,
                      style: CoraTextStyles.label.copyWith(color: c.text),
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

/// 사진 위에 얹는 표지(NStorePage·N5Page): 모서리 28, 아래 160은 어둡게 눕히고, 왼쪽 위에
/// `링크에서 자동으로 만들었어요`(네이버로 만든 가게는 `네이버에서 가져왔어요`) 알약, 왼쪽 아래에
/// `업종, 동네`와 가게 이름. 높이는 [height]다(256, 주소 칸이 더해지면 232). 아래 두 버튼이 세로로
/// 쌓이면서 겹치지 않게 300에서 줄였다(M19G5).
///
/// 사진이 없으면 N5처럼 `surface` 바탕에 카메라와 `사진을 올려 주세요`를 가운데 두고, 글자는 하얀 글자
/// 대신 `text`·`textSecondary`다(어둡게 눕히는 덮개도 없다). 가져온 칸 옆에는 `네이버` 알약이 붙는다.
class _Cover extends StatelessWidget {
  const _Cover({
    required this.store,
    required this.height,
    required this.onPickPhoto,
  });

  final MyStore store;
  final double height;
  final VoidCallback onPickPhoto;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final line = store.categoryAndNeighborhood;
    final name = (store.name ?? '').trim();
    final naverFilled = store.naverFilledFields;
    final hasPhoto = (store.coverPhotoUrl ?? '').isNotEmpty;
    final chip = naverFilled.isNotEmpty
        ? StorePagePreviewPage.naverFilledChip
        : store.wasAutoFilled
        ? StorePagePreviewPage.autoFilledChip
        : null;
    final lineColor = hasPhoto ? c.onPhotoSecondary : c.textSecondary;
    final nameColor = hasPhoto ? c.onPhoto : c.text;
    return SizedBox(
      height: height,
      child: Stack(
        fit: StackFit.expand,
        children: [
          Semantics(
            container: true,
            // 사진이 없을 때는 이미지가 아니다(바탕색뿐).
            image: hasPhoto,
            label: '가게 대표 사진',
            child: ExcludeSemantics(
              child: ClipRRect(
                borderRadius: BorderRadius.circular(CoraRadius.xxl),
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    CoraNetworkPhoto(
                      url: store.coverPhotoUrl,
                      // CSS object-position: 50% 45%.
                      alignment: const Alignment(0, -0.1),
                      // 사진이 없으면 N5처럼 `surface`, 있으면(불러오는 동안) 따뜻한 베이지.
                      background: hasPhoto ? c.coverPlaceholder : c.surface,
                    ),
                    if (hasPhoto)
                      Positioned(
                        left: 0,
                        right: 0,
                        bottom: 0,
                        height: 160,
                        child: DecoratedBox(
                          decoration: BoxDecoration(
                            gradient: LinearGradient(
                              begin: Alignment.topCenter,
                              end: Alignment.bottomCenter,
                              colors: [
                                c.photoScrim.withValues(alpha: 0),
                                c.photoScrim.withValues(alpha: 0.75),
                              ],
                            ),
                          ),
                        ),
                      ),
                  ],
                ),
              ),
            ),
          ),
          // 알약·이름 묶음·사진 자리는 서로 크기를 알아야 겹치지 않아 한 레이아웃에서 놓는다.
          Positioned.fill(
            child: CustomMultiChildLayout(
              delegate: _CoverLayout(
                hasChip: chip != null,
                hasPrompt: !hasPhoto,
                promptCenter: height * 0.44,
              ),
              children: [
                if (chip != null)
                  LayoutId(
                    id: _CoverSlot.chip,
                    child: ExcludeSemantics(child: _CoverChip(label: chip)),
                  ),
                LayoutId(
                  id: _CoverSlot.name,
                  child: ExcludeSemantics(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        if (line != null)
                          Text.rich(
                            TextSpan(
                              text: line,
                              style: CoraTextStyles.meta.copyWith(
                                color: lineColor,
                              ),
                              children: [
                                if (naverFilled.contains('category') ||
                                    naverFilled.contains('region'))
                                  NaverFilledTag.span(),
                              ],
                            ),
                          ),
                        if (name.isNotEmpty) ...[
                          const SizedBox(height: 2),
                          Text.rich(
                            TextSpan(
                              text: name,
                              style: CoraTextStyles.title.copyWith(
                                letterSpacing: -1.04,
                                height: 1.448,
                                color: nameColor,
                              ),
                              children: [
                                if (naverFilled.contains('name'))
                                  NaverFilledTag.span(),
                              ],
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
                if (!hasPhoto)
                  LayoutId(
                    id: _CoverSlot.prompt,
                    child: _PhotoPrompt(onTap: onPickPhoto),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

enum _CoverSlot { chip, name, prompt }

/// 표지 위 세 조각의 자리. 알약은 왼쪽 위 14·14, 이름 묶음은 왼쪽 아래(좌우 18, 아래 16)다.
/// 사진 자리는 N5처럼 가운데가 표지 높이의 44% 지점에 오되, 이름 묶음(이름이 길어 줄이 늘거나 글자를
/// 키우면 위로 자란다)과 알약에 닿지 않도록 그 사이의 남은 공간 안으로만 놓는다. 남은 공간에 카메라와
/// 글자가 다 안 들어가면 글자를 빼고 카메라만, 카메라도 안 들어가면 사진 자리를 놓지 않는다(고치기
/// 화면의 사진 칸으로 올릴 수 있다).
class _CoverLayout extends MultiChildLayoutDelegate {
  _CoverLayout({
    required this.hasChip,
    required this.hasPrompt,
    required this.promptCenter,
  });

  final bool hasChip;
  final bool hasPrompt;

  /// 사진 자리 가운데의 시안 위치(표지 높이의 44%).
  final double promptCenter;

  static const _gap = 6.0;

  @override
  void performLayout(Size size) {
    var minTop = 0.0;
    if (hasChip) {
      final chip = layoutChild(
        _CoverSlot.chip,
        BoxConstraints(maxWidth: size.width - 28, maxHeight: size.height),
      );
      positionChild(_CoverSlot.chip, const Offset(14, 14));
      minTop = 14 + chip.height + _gap;
    }
    final name = layoutChild(
      _CoverSlot.name,
      BoxConstraints(
        minWidth: size.width - 36,
        maxWidth: size.width - 36,
        maxHeight: size.height,
      ),
    );
    final nameTop = size.height - 16 - name.height;
    positionChild(_CoverSlot.name, Offset(18, nameTop));
    if (!hasPrompt) return;
    // 알약 아래부터 이름 묶음 위까지가 사진 자리가 놓일 수 있는 공간이다.
    final room = nameTop - _gap - minTop;
    final prompt = layoutChild(
      _CoverSlot.prompt,
      BoxConstraints(maxWidth: size.width, maxHeight: room < 0 ? 0 : room),
    );
    final desired = promptCenter - prompt.height / 2;
    final top = math.max(
      minTop,
      math.min(desired, nameTop - _gap - prompt.height),
    );
    positionChild(
      _CoverSlot.prompt,
      Offset((size.width - prompt.width) / 2, top),
    );
  }

  @override
  bool shouldRelayout(_CoverLayout old) =>
      old.hasChip != hasChip ||
      old.hasPrompt != hasPrompt ||
      old.promptCenter != promptCenter;
}

/// 표지 왼쪽 위의 알약(`링크에서 자동으로 만들었어요`·`네이버에서 가져왔어요`).
class _CoverChip extends StatelessWidget {
  const _CoverChip({required this.label});

  final String label;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: c.photoChip,
        borderRadius: BorderRadius.circular(CoraRadius.pill),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            // 알약 바탕이 두 모드 모두 밝은 흰색이라 별도 글자색(#17181C)을 쓴다(DarkM19G5).
            StoreIcon(StoreIconPainter.sparkle(c.onPhotoChip)),
            const SizedBox(width: 6),
            Flexible(
              child: Text(
                label,
                style: CoraTextStyles.caption.copyWith(color: c.onPhotoChip),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// 사진이 없을 때 표지 가운데의 `사진을 올려 주세요`(N5): 52 둥근 카메라 버튼(`pill-sel` 바탕), 6 아래
/// 13/500 보조색 글자. 누르면 사진을 올리는 고치기 화면이 열린다.
class _PhotoPrompt extends StatelessWidget {
  const _PhotoPrompt({required this.onTap});

  final VoidCallback onTap;

  static const _camera = 52.0;
  static const _space = 6.0;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final style = CoraTextStyles.label.copyWith(color: c.textSecondary);
    final textHeight =
        MediaQuery.textScalerOf(context).scale(style.fontSize!) * style.height!;
    return LayoutBuilder(
      builder: (context, constraints) {
        // 이름이 길어 위의 남은 공간이 좁으면 글자를 빼고 카메라만, 카메라도 안 들어가면 놓지 않는다.
        final room = constraints.maxHeight;
        if (room < _camera) return const SizedBox.shrink();
        final showText = room >= _camera + _space + textHeight;
        return Semantics(
          container: true,
          button: true,
          label: StorePagePreviewPage.photoPrompt,
          onTap: onTap,
          child: ExcludeSemantics(
            child: CoraPressable(
              key: const ValueKey('storePage.photoPrompt'),
              onTap: onTap,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  DecoratedBox(
                    decoration: BoxDecoration(
                      color: c.notifyTabSelected,
                      shape: BoxShape.circle,
                    ),
                    child: SizedBox.square(
                      dimension: _camera,
                      child: Center(
                        child: StoreIcon(
                          StoreIconPainter.photoCamera(c.text),
                          size: 24,
                        ),
                      ),
                    ),
                  ),
                  if (showText) ...[
                    const SizedBox(height: _space),
                    Text(StorePagePreviewPage.photoPrompt, style: style),
                  ],
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}

/// 주소 칸(N5): 모서리 18, `surface` 바탕, 안쪽 12/14, 핀 20(보조색)과 10 띄운 라벨 12(보조색)·`네이버`
/// 알약, 2 아래 값 15/500. 누르면 주소를 고치는 화면이 열린다.
class _PlaceRow extends StatelessWidget {
  const _PlaceRow({
    required this.address,
    required this.fromNaver,
    required this.onTap,
  });

  final String address;
  final bool fromNaver;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      container: true,
      button: true,
      label: StorePagePreviewPage.addressLabel,
      // 시각의 `네이버` 알약은 ExcludeSemantics 안이라 값에 넣어 읽히게 한다.
      value: fromNaver ? '$address, 네이버에서 가져옴' : address,
      onTap: onTap,
      child: ExcludeSemantics(
        child: CoraPressable(
          key: const ValueKey('storePage.address'),
          onTap: onTap,
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: c.surface,
              borderRadius: BorderRadius.circular(CoraRadius.lg),
            ),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              child: Row(
                spacing: 10,
                children: [
                  StoreIcon(StoreIconPainter.pin(c.textSecondary), size: 20),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text.rich(
                          TextSpan(
                            text: StorePagePreviewPage.addressLabel,
                            style: CoraTextStyles.fieldLabel.copyWith(
                              color: c.textSecondary,
                            ),
                            children: [if (fromNaver) NaverFilledTag.span()],
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          address,
                          style: CoraTextStyles.buttonMedium.copyWith(
                            color: c.text,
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
      ),
    );
  }
}

/// 항목 칸 2열(NStorePage `dl`): 칸 사이 8. 칸을 누르면 그 항목을 고치는 화면이 열린다.
class _Grid extends StatelessWidget {
  const _Grid({required this.store, required this.onEdit});

  final MyStore store;
  final void Function(StoreTextField field) onEdit;

  @override
  Widget build(BuildContext context) {
    final tiles = [
      CoraInfoTile(
        label: '대표 메뉴',
        value: store.signatureMenu,
        onTap: () => onEdit(StoreTextField.signatureMenu),
      ),
      CoraInfoTile(
        label: '영업시간',
        value: store.hours,
        onTap: () => onEdit(StoreTextField.hours),
      ),
      CoraInfoTile(
        label: '좌석',
        value: store.seats,
        onTap: () => onEdit(StoreTextField.seats),
      ),
      CoraInfoTile(
        label: '찍기 좋은 시간',
        value: store.bestShootingTime,
        onTap: () => onEdit(StoreTextField.bestShootingTime),
      ),
    ];
    return Column(
      spacing: 8,
      children: [
        for (var i = 0; i < tiles.length; i += 2)
          IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 8,
              children: [
                Expanded(child: tiles[i]),
                Expanded(child: tiles[i + 1]),
              ],
            ),
          ),
      ],
    );
  }
}

/// 카드 안의 작은 알약 버튼(NStorePage `고치기`): 높이 32, 안쪽 12, 12/500, 연한 라임 채움.
class _SoftButton extends StatelessWidget {
  const _SoftButton({required this.label, required this.onTap});

  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      container: true,
      button: true,
      label: label,
      onTap: onTap,
      child: ExcludeSemantics(
        child: CoraPressable(
          onTap: onTap,
          child: SizedBox(
            height: 32,
            child: DecoratedBox(
              decoration: BoxDecoration(
                color: c.softAction,
                borderRadius: BorderRadius.circular(CoraRadius.pill),
              ),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 12),
                child: Center(
                  widthFactor: 1,
                  child: Text(
                    label,
                    style: CoraTextStyles.caption.copyWith(
                      color: c.onSoftAction,
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
