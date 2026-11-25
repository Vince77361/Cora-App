import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/navigation/app_routes.dart';
import '../../../../core/navigation/cora_transitions.dart';
import '../../../../core/regions.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shadows.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_network_photo.dart';
import '../../../../core/ui/cora_pressable.dart';
import '../../../../core/ui/cora_primary_button.dart';
import '../../../../core/ui/cora_state_view.dart';
import '../../../../core/ui/cora_step_header.dart';
import '../../../featured_posts/presentation/featured_posts_text.dart';
import '../../../featured_posts/presentation/viewmodels/featured_posts_view_model.dart';
import '../../domain/blog_id.dart';
import '../creator_profile_text.dart';
import '../viewmodels/creator_profile_setup_view_model.dart';

// 소개 글 길이. 서버의 `MAX_BIO_CHARS`와 같다.
const _bioMaxLength = 100;

/// 크리에이터 최소 프로필 만들기. 이 화면은 기획 캔버스에 없다. 모양은 가장 가까운 화면인
/// NEditProfile(원형 사진, `사진 바꾸기` 버튼)과 NStoreLink(제목, 입력 칸, 아래 버튼)를 따른다.
///
/// 활동 이름과 (전국 또는 시·도)가 있어야 `시작하기`가 켜진다. 처음 만들면 저장 뒤에 협업 원칙(09)이 이어지고,
/// 이미 만든 프로필을 고치는 [editing]이면 지금 값으로 채워 열리고 저장하면 왔던 화면으로 돌아간다.
class CreatorProfileSetupPage extends ConsumerStatefulWidget {
  const CreatorProfileSetupPage({super.key, this.editing = false});

  /// 프로필 고치기. 제목과 단추 문구는 만들 때와 같다.
  final bool editing;

  static const saveFailed = '저장하지 못했어요. 다시 시도해 주세요.';
  static const photoTooLarge = '사진이 너무 커요. 5MB 이하로 골라 주세요.';

  // 캔버스에 없는 문구(사진 올리기 주소를 한 시간에 30번 넘게 받은 경우).
  static const rateLimited = '사진을 너무 많이 올렸어요. 잠시 뒤에 다시 시도해 주세요.';

  @visibleForTesting
  static const nameFieldKey = ValueKey<String>('creatorProfile.name');
  @visibleForTesting
  static const regionTileKey = ValueKey<String>('creatorProfile.region');
  @visibleForTesting
  static const sigunguFieldKey = ValueKey<String>('creatorProfile.sigungu');
  @visibleForTesting
  static const focusFieldKey = ValueKey<String>('creatorProfile.focus');
  @visibleForTesting
  static const instagramFieldKey = ValueKey<String>('creatorProfile.instagram');
  @visibleForTesting
  static const bioFieldKey = ValueKey<String>('creatorProfile.bio');
  @visibleForTesting
  static const blogFieldKey = ValueKey<String>('creatorProfile.blog');
  @visibleForTesting
  static const featuredPostsTileKey = ValueKey<String>(
    'creatorProfile.featuredPosts',
  );
  @visibleForTesting
  static const sidoListKey = ValueKey<String>('creatorProfile.sidoList');

  @override
  ConsumerState<CreatorProfileSetupPage> createState() =>
      _CreatorProfileSetupPageState();
}

class _CreatorProfileSetupPageState
    extends ConsumerState<CreatorProfileSetupPage> {
  final _name = TextEditingController();
  final _sigungu = TextEditingController();
  final _focus = TextEditingController();
  final _instagram = TextEditingController();
  final _bio = TextEditingController();
  final _blog = TextEditingController();

  // 서버에서 읽은 지금 값으로 칸을 한 번만 채운다. 그 뒤의 글자는 사람이 쓴 것이라 덮지 않는다.
  var _filled = false;

  @override
  void initState() {
    super.initState();
    ref.listenManual(
      creatorProfileSetupViewModelProvider,
      (_, next) => _fill(next.value),
      fireImmediately: true,
    );
  }

  void _fill(CreatorProfileSetupState? s) {
    // 읽기에 실패한 상태로는 채우지 않는다: 다시 시도해 성공하면 그때 채운다.
    if (_filled || s == null || s.loadFailed) return;
    _filled = true;
    _name.text = s.displayName;
    _sigungu.text = s.regionSigungu;
    _focus.text = s.contentFocus;
    _instagram.text = s.instagramHandle;
    _bio.text = s.bio;
    _blog.text = s.naverBlog;
  }

  @override
  void dispose() {
    _name.dispose();
    _sigungu.dispose();
    _focus.dispose();
    _instagram.dispose();
    _bio.dispose();
    _blog.dispose();
    super.dispose();
  }

  // 주소를 통째로 붙여 넣어도 칸에는 아이디만 남긴다(서버는 아이디만 받는다).
  void _onBlogChanged(String value) {
    final id = blogIdFrom(value);
    if (id != value) {
      _blog.value = TextEditingValue(
        text: id,
        selection: TextSelection.collapsed(offset: id.length),
      );
    }
    ref.read(creatorProfileSetupViewModelProvider.notifier).setNaverBlog(id);
  }

  void _back() {
    if (context.canPop()) {
      context.pop();
    } else {
      // 첫 화면으로 들어왔으면 쌓인 화면이 없다. 역할을 다시 고를 수 있게 A1로 간다.
      context.go(AppRoutes.role);
    }
  }

  Future<void> _chooseRegion(CreatorProfileSetupState state) async {
    FocusManager.instance.primaryFocus?.unfocus();
    final current = state.nationwide
        ? CreatorProfileText.nationwideRow
        : state.regionSido;
    final picked = await Navigator.of(context, rootNavigator: true)
        .push<String>(
          CoraTransitions.sheet<String>(
            _SidoSheet(selected: current),
          ).createRoute(context),
        );
    if (picked == null || !mounted) return;
    final vm = ref.read(creatorProfileSetupViewModelProvider.notifier);
    if (picked == CreatorProfileText.nationwideRow) {
      // 전국이면 구·군 칸이 사라지므로 칸의 글자도 함께 비운다.
      _sigungu.clear();
      vm.setNationwide();
    } else {
      vm.setRegionSido(picked);
    }
  }

  Future<void> _submit() async {
    FocusManager.instance.primaryFocus?.unfocus();
    final saved = await ref
        .read(creatorProfileSetupViewModelProvider.notifier)
        .submit();
    if (!saved || !mounted) return;
    if (widget.editing) {
      // 고치기는 왔던 화면으로 돌아간다. 협업 원칙은 이미 지나온 단계다.
      if (context.canPop()) {
        context.pop();
      } else {
        context.go(AppRoutes.creator);
      }
      return;
    }
    // 프로필 다음에 협업 원칙(09)이 이어진다. 원칙은 강제하지 않으므로 09의 `나중에`로 건너뛸 수 있다.
    context.go(AppRoutes.creatorPrinciples);
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final vm = ref.read(creatorProfileSetupViewModelProvider.notifier);
    final s = ref.watch(creatorProfileSetupViewModelProvider).value;
    final state = s ?? const CreatorProfileSetupState();
    final bottom = math.max(32.0, MediaQuery.viewPaddingOf(context).bottom);
    // 고치기에서 지금 프로필을 읽는 중이거나 못 읽었으면 빈 폼 대신 상태 카드를 보인다(빈 폼에 저장하면 기존
    // 값이 지워진다).
    if (widget.editing && (s == null || state.loadFailed)) {
      return Scaffold(
        body: SafeArea(
          bottom: false,
          child: Column(
            children: [
              SizedBox(
                height: 64,
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 8),
                  child: Align(
                    alignment: Alignment.centerLeft,
                    child: CoraBackButton(onPressed: _back),
                  ),
                ),
              ),
              Expanded(
                child: s == null
                    ? const CoraStateView.loading()
                    : CoraStateView.loadFailed(
                        title: CreatorProfileText.loadFailed,
                        onRetry: () => ref.invalidate(
                          creatorProfileSetupViewModelProvider,
                        ),
                      ),
              ),
            ],
          ),
        ),
      );
    }
    final message = switch (state.error) {
      CreatorProfileSetupError.photoTooLarge =>
        CreatorProfileSetupPage.photoTooLarge,
      CreatorProfileSetupError.saveFailed => CreatorProfileSetupPage.saveFailed,
      CreatorProfileSetupError.rateLimited =>
        CreatorProfileSetupPage.rateLimited,
      null => null,
    };

    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            // 캔버스 NStoreLink 머리글: 높이 64, 좌우 8.
            SizedBox(
              height: 64,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 8),
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: CoraBackButton(onPressed: _back),
                ),
              ),
            ),
            Expanded(
              child: SingleChildScrollView(
                keyboardDismissBehavior:
                    ScrollViewKeyboardDismissBehavior.onDrag,
                padding: const EdgeInsets.only(top: 24, bottom: 24),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 24),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '어떤 이름으로\n활동하나요?',
                            style: CoraTextStyles.headline.copyWith(
                              color: c.text,
                            ),
                          ),
                          const SizedBox(height: 12),
                          Text(
                            '가게 사장님에게 이 이름으로 보여요.',
                            style: CoraTextStyles.body.copyWith(
                              color: c.textSecondary,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 28),
                    _PhotoPicker(
                      photo: state.photo?.bytes,
                      photoUrl: state.photoUrl,
                      onPick: vm.pickPhoto,
                    ),
                    const SizedBox(height: 24),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        spacing: 10,
                        children: [
                          _TextBox(
                            fieldKey: CreatorProfileSetupPage.nameFieldKey,
                            label: '활동 이름',
                            controller: _name,
                            onChanged: vm.setDisplayName,
                            maxLength: 20,
                          ),
                          _RegionTile(
                            tileKey: CreatorProfileSetupPage.regionTileKey,
                            value: state.nationwide
                                ? CreatorProfileText.nationwideValue
                                : state.regionSido,
                            onTap: () => _chooseRegion(state),
                          ),
                          // 전국이면 구·군을 물을 까닭이 없다.
                          if (!state.nationwide)
                            _TextBox(
                              fieldKey: CreatorProfileSetupPage.sigunguFieldKey,
                              label: '구·군 (선택)',
                              hint: CreatorProfileText.sigunguHint,
                              controller: _sigungu,
                              onChanged: vm.setRegionSigungu,
                              maxLength: 20,
                            ),
                          _TextBox(
                            fieldKey: CreatorProfileSetupPage.focusFieldKey,
                            label: '주로 만드는 콘텐츠 (선택)',
                            hint: '예: 맛집 릴스',
                            controller: _focus,
                            onChanged: vm.setContentFocus,
                            maxLength: 30,
                          ),
                          _TextBox(
                            fieldKey: CreatorProfileSetupPage.instagramFieldKey,
                            label: '인스타그램 아이디 (선택)',
                            controller: _instagram,
                            onChanged: vm.setInstagramHandle,
                            // 서버가 받는 글자만(영문, 숫자, 점, 밑줄, 맨 앞의 @).
                            formatters: [
                              FilteringTextInputFormatter.allow(
                                RegExp(r'[A-Za-z0-9._@]'),
                              ),
                            ],
                            maxLength: 31,
                            keyboardType: TextInputType.url,
                          ),
                          _TextBox(
                            fieldKey: CreatorProfileSetupPage.bioFieldKey,
                            label: CreatorProfileText.bioLabel,
                            controller: _bio,
                            onChanged: vm.setBio,
                            maxLength: _bioMaxLength,
                            keyboardType: TextInputType.multiline,
                            textInputAction: TextInputAction.newline,
                            minLines: 3,
                            maxLines: 5,
                            counter: CreatorProfileText.bioCounter(
                              state.bio.characters.length,
                            ),
                            errorText: state.bioError,
                          ),
                          _TextBox(
                            fieldKey: CreatorProfileSetupPage.blogFieldKey,
                            label: CreatorProfileText.blogLabel,
                            hint: CreatorProfileText.blogHint,
                            controller: _blog,
                            onChanged: _onBlogChanged,
                            // 주소를 붙여 넣을 수 있게 넉넉히 받고, 아이디만 남긴다.
                            maxLength: 200,
                            keyboardType: TextInputType.url,
                            errorText: state.blogError,
                          ),
                          // 가게 사장님에게 가장 먼저 보이는 대표 게시물(최대 4개). 캔버스에 없는 줄이고, 누르면 대표 게시물 화면이 열린다.
                          _FeaturedPostsTile(
                            tileKey:
                                CreatorProfileSetupPage.featuredPostsTileKey,
                            count: ref
                                .watch(featuredPostsViewModelProvider)
                                .value
                                ?.items
                                .length,
                            onTap: () =>
                                context.push(AppRoutes.creatorFeaturedPosts),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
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
                            color: c.textSecondary,
                          ),
                        ),
                      ),
                    ),
                  CoraPrimaryButton(
                    label: '시작하기',
                    look: CoraPrimaryButtonLook.accent,
                    onPressed: state.canSubmit ? _submit : null,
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

/// 입력 칸 한 개(NStoreLink): 모서리 20, `surface` 바탕, 안쪽 14/16, 라벨 13/500 → 6 → 값 15.
class _TextBox extends StatelessWidget {
  const _TextBox({
    required this.fieldKey,
    required this.label,
    required this.controller,
    required this.onChanged,
    required this.maxLength,
    this.hint,
    this.formatters = const [],
    this.keyboardType,
    this.textInputAction = TextInputAction.next,
    this.minLines,
    this.maxLines = 1,
    this.counter,
    this.errorText,
  });

  final Key fieldKey;
  final String label;
  final String? hint;
  final TextEditingController controller;
  final ValueChanged<String> onChanged;
  final int maxLength;
  final List<TextInputFormatter> formatters;
  final TextInputType? keyboardType;
  final TextInputAction textInputAction;

  /// 여러 줄 칸(소개 글)의 줄 수. 한 줄 칸은 [minLines]를 비운다.
  final int? minLines;
  final int? maxLines;

  /// 칸 오른쪽 아래의 글자 수(`n/100`). 없으면 그리지 않는다.
  final String? counter;

  /// 서버가 돌려준 안내. 칸 바로 아래에 보인다.
  final String? errorText;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final valueStyle = CoraTextStyles.body.copyWith(
      height: CoraTextStyles.bodySmall.height,
      color: c.text,
    );
    final box = DecoratedBox(
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: BorderRadius.circular(CoraRadius.field),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        child: MergeSemantics(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                label,
                style: CoraTextStyles.label.copyWith(color: c.textSecondary),
              ),
              const SizedBox(height: 6),
              TextField(
                key: fieldKey,
                controller: controller,
                onChanged: onChanged,
                keyboardType: keyboardType,
                textInputAction: textInputAction,
                minLines: minLines,
                maxLines: maxLines,
                style: valueStyle,
                cursorColor: c.text,
                inputFormatters: [
                  LengthLimitingTextInputFormatter(maxLength),
                  ...formatters,
                ],
                // 앱 테마의 입력칸 테두리(실선)를 쓰지 않는다. 칸 모양은 바깥 상자가 그린다.
                // `InputDecoration.collapsed`도 테마의 테두리를 물려받아 직접 끈다.
                decoration: InputDecoration(
                  isCollapsed: true,
                  isDense: true,
                  contentPadding: EdgeInsets.zero,
                  border: InputBorder.none,
                  enabledBorder: InputBorder.none,
                  focusedBorder: InputBorder.none,
                  disabledBorder: InputBorder.none,
                  hintText: hint,
                  hintStyle: valueStyle.copyWith(color: c.textSecondary),
                ),
              ),
              if (counter != null) ...[
                const SizedBox(height: 6),
                Align(
                  alignment: Alignment.centerRight,
                  child: Text(
                    counter!,
                    style: CoraTextStyles.meta.copyWith(color: c.textSecondary),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
    final message = errorText;
    if (message == null) return box;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        box,
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
          child: Semantics(
            liveRegion: true,
            child: Text(
              message,
              style: CoraTextStyles.meta.copyWith(color: c.textSecondary),
            ),
          ),
        ),
      ],
    );
  }
}

/// 활동 지역(시·도) 칸. 누르면 시트에서 고른다.
class _RegionTile extends StatelessWidget {
  const _RegionTile({
    required this.tileKey,
    required this.value,
    required this.onTap,
  });

  final Key tileKey;
  final String? value;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final valueStyle = CoraTextStyles.body.copyWith(
      height: CoraTextStyles.bodySmall.height,
    );
    return Semantics(
      container: true,
      button: true,
      onTap: onTap,
      child: CoraPressable(
        onTap: onTap,
        child: DecoratedBox(
          key: tileKey,
          decoration: BoxDecoration(
            color: c.surface,
            borderRadius: BorderRadius.circular(CoraRadius.field),
          ),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '활동 지역',
                        style: CoraTextStyles.label.copyWith(
                          color: c.textSecondary,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        value ?? '시·도 고르기',
                        style: valueStyle.copyWith(
                          color: value == null ? c.textSecondary : c.text,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                CustomPaint(
                  size: const Size.square(18),
                  painter: _ChevronDownPainter(c.textSecondary),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// `대표 게시물` 줄. 입력 칸과 같은 모양이고 누르면 대표 게시물 화면이 열린다. 오른쪽에 지금 고른 개수(`n / 4`)가 보인다.
class _FeaturedPostsTile extends StatelessWidget {
  const _FeaturedPostsTile({
    required this.tileKey,
    required this.count,
    required this.onTap,
  });

  final Key tileKey;

  /// 지금 대표 게시물 수. 아직 읽는 중이면 null.
  final int? count;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final valueStyle = CoraTextStyles.body.copyWith(
      height: CoraTextStyles.bodySmall.height,
    );
    final n = count ?? 0;
    return Semantics(
      container: true,
      button: true,
      onTap: onTap,
      child: CoraPressable(
        onTap: onTap,
        child: DecoratedBox(
          key: tileKey,
          decoration: BoxDecoration(
            color: c.surface,
            borderRadius: BorderRadius.circular(CoraRadius.field),
          ),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        FeaturedPostsText.tileLabel,
                        style: CoraTextStyles.label.copyWith(
                          color: c.textSecondary,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        FeaturedPostsText.counter(n),
                        style: valueStyle.copyWith(
                          color: n == 0 ? c.textSecondary : c.text,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                CustomPaint(
                  size: const Size.square(18),
                  painter: _ChevronRightPainter(c.textSecondary),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// 시·도 고르기 시트. 17개를 한 줄씩 보여 주고 누르면 그 값으로 닫는다.
class _SidoSheet extends StatelessWidget {
  const _SidoSheet({required this.selected});

  final String? selected;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final bottom = MediaQuery.viewPaddingOf(context).bottom;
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
              key: CreatorProfileSetupPage.sidoListKey,
              padding: EdgeInsets.fromLTRB(8, 0, 8, bottom + 16),
              children: [
                // 맨 위에 두는 "상관없음". 고르면 시·도·구·군을 모두 비운다.
                _SidoRow(
                  label: CreatorProfileText.nationwideRow,
                  selected: CreatorProfileText.nationwideRow == selected,
                  onTap: () => Navigator.of(
                    context,
                  ).pop(CreatorProfileText.nationwideRow),
                ),
                for (final sido in sidoList)
                  _SidoRow(
                    label: sido,
                    selected: sido == selected,
                    onTap: () => Navigator.of(context).pop(sido),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _SidoRow extends StatelessWidget {
  const _SidoRow({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      container: true,
      button: true,
      selected: selected,
      onTap: onTap,
      child: CoraPressable(
        onTap: onTap,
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
                if (selected)
                  CustomPaint(
                    size: const Size.square(18),
                    painter: _CheckPainter(c.text),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// 맨 위 원형 사진 자리(NEditProfile): 104 원, 오른쪽 아래에 36 둥근 `사진 바꾸기` 버튼. 아래에
/// 글자 버튼이 있다. 사진을 고르면 원 안에 보인다.
class _PhotoPicker extends StatelessWidget {
  const _PhotoPicker({
    required this.photo,
    required this.photoUrl,
    required this.onPick,
  });

  final Uint8List? photo;

  /// 이미 저장된 사진의 주소(고치기). 새로 고른 [photo]가 있으면 그것이 먼저 보인다.
  final String? photoUrl;
  final VoidCallback onPick;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Column(
      children: [
        ExcludeSemantics(
          child: CoraPressable(
            onTap: onPick,
            child: SizedBox(
              width: 104,
              height: 104,
              child: Stack(
                children: [
                  Positioned.fill(
                    child: ClipOval(
                      child: ColoredBox(
                        color: c.avatarPlaceholder,
                        child: photo == null
                            ? CoraNetworkPhoto(
                                url: photoUrl,
                                background: c.avatarPlaceholder,
                              )
                            : Image.memory(
                                photo!,
                                fit: BoxFit.cover,
                                gaplessPlayback: true,
                                errorBuilder: (context, error, stack) =>
                                    const SizedBox.expand(),
                              ),
                      ),
                    ),
                  ),
                  Positioned(
                    right: 0,
                    bottom: 0,
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        color: c.avatarEditButton,
                        shape: BoxShape.circle,
                        boxShadow: CoraShadows.avatarEdit(c.avatarEditShadow),
                      ),
                      child: SizedBox.square(
                        dimension: 36,
                        child: Center(
                          child: CustomPaint(
                            size: const Size.square(18),
                            painter: _CameraPainter(c.text),
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
        const SizedBox(height: 8),
        Semantics(
          container: true,
          button: true,
          onTap: onPick,
          child: CoraPressable(
            onTap: onPick,
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 44),
              child: Center(
                widthFactor: 1,
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  child: Text(
                    photo == null && photoUrl == null
                        ? '사진 고르기 (선택)'
                        : '사진 바꾸기',
                    style: CoraTextStyles.label.copyWith(
                      color: c.textSecondary,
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

/// 캔버스의 카메라 아이콘: viewBox 24, 두께 2, `M4 8h3l2-3h6l2 3h3v11H4z`와 중심 (12,13) 반지름 3.5 원.
class _CameraPainter extends CustomPainter {
  const _CameraPainter(this.color);

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final k = size.width / 24;
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2 * k
      ..strokeJoin = StrokeJoin.round;
    final body = Path()
      ..moveTo(4 * k, 8 * k)
      ..relativeLineTo(3 * k, 0)
      ..relativeLineTo(2 * k, -3 * k)
      ..relativeLineTo(6 * k, 0)
      ..relativeLineTo(2 * k, 3 * k)
      ..relativeLineTo(3 * k, 0)
      ..lineTo(23 * k, 19 * k)
      ..lineTo(4 * k, 19 * k)
      ..close();
    canvas.drawPath(body, paint);
    canvas.drawCircle(Offset(12 * k, 13 * k), 3.5 * k, paint);
  }

  @override
  bool shouldRepaint(_CameraPainter old) => old.color != color;
}

class _ChevronRightPainter extends CustomPainter {
  const _ChevronRightPainter(this.color);

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final k = size.width / 24;
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2 * k
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    canvas.drawPath(
      Path()
        ..moveTo(9 * k, 6 * k)
        ..lineTo(15 * k, 12 * k)
        ..lineTo(9 * k, 18 * k),
      paint,
    );
  }

  @override
  bool shouldRepaint(_ChevronRightPainter old) => old.color != color;
}

class _ChevronDownPainter extends CustomPainter {
  const _ChevronDownPainter(this.color);

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final k = size.width / 24;
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2 * k
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    canvas.drawPath(
      Path()
        ..moveTo(6 * k, 9 * k)
        ..lineTo(12 * k, 15 * k)
        ..lineTo(18 * k, 9 * k),
      paint,
    );
  }

  @override
  bool shouldRepaint(_ChevronDownPainter old) => old.color != color;
}

/// 캔버스의 체크 아이콘 경로 `M5 12l5 5 9-10`(viewBox 24).
class _CheckPainter extends CustomPainter {
  const _CheckPainter(this.color);

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final k = size.width / 24;
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.4 * k
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    canvas.drawPath(
      Path()
        ..moveTo(5 * k, 12 * k)
        ..relativeLineTo(5 * k, 5 * k)
        ..relativeLineTo(9 * k, -10 * k),
      paint,
    );
  }

  @override
  bool shouldRepaint(_CheckPainter old) => old.color != color;
}
