import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/media/media_picker.dart';
import '../../../../core/navigation/app_routes.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_page_header.dart';
import '../../../../core/ui/cora_pressable.dart';
import '../../../../core/ui/cora_primary_button.dart';
import '../../../../core/ui/cora_state_view.dart';
import '../../../../core/ui/cora_toast.dart';
import '../../../blog_import/domain/blog_photo_import.dart';
import '../../../instagram_connect/presentation/viewmodels/instagram_connect_view_model.dart';
import '../../domain/featured_post.dart';
import '../featured_posts_text.dart';
import '../viewmodels/featured_posts_view_model.dart';
import '../widgets/blog_id_sheet.dart';
import '../widgets/featured_post_buttons.dart';
import '../widgets/featured_post_icon.dart';
import '../widgets/how_to_sheet.dart';
import '../widgets/leave_sheet.dart';
import '../widgets/personal_account_notice.dart';
import '../widgets/post_row.dart';
import '../widgets/post_sheet.dart';

/// 대표 게시물(캔버스 M19G6Empty·Full·Sheet·Personal). 가게 사장님에게 가장 먼저 보이는 게시물 최대 3개를 인스타그램이나
/// 사진첩에서 골라 담고, 꾹 눌러 끌어 순서를 바꾼다. 바뀐 것은 `저장하기`를 눌러야 서버에 한 번에 저장된다(1번이 카드 첫 장).
class FeaturedPostsPage extends ConsumerStatefulWidget {
  const FeaturedPostsPage({super.key});

  /// `블로그에서 고르기`로 갈 경로. 아이디가 없으면 경로 대신 안내 시트라 null이다.
  static String? routeFor(BlogEntry entry) => switch (entry) {
    BlogEntry.needsBlogId => null,
    BlogEntry.verify => AppRoutes.creatorBlogVerify,
    BlogEntry.pick => AppRoutes.creatorBlogPick,
  };

  @override
  ConsumerState<FeaturedPostsPage> createState() => _FeaturedPostsPageState();
}

class _FeaturedPostsPageState extends ConsumerState<FeaturedPostsPage> {
  /// 시트가 열려 있는 동안 라임 고리를 두를 칸.
  int? _openedIndex;

  /// `블로그에서 고르기`가 서버에 확인 상태를 묻는 중. 두 번 눌러 화면이 두 번 열리지 않게 한다.
  bool _blogBusy = false;

  FeaturedPostsViewModel get _vm =>
      ref.read(featuredPostsViewModelProvider.notifier);

  void _back() {
    if (Navigator.of(context).canPop()) {
      // maybePop이어야 바뀐 것이 있을 때 PopScope가 가로채 저장 여부를 묻는다.
      Navigator.of(context).maybePop();
    } else {
      context.go(AppRoutes.creator);
    }
  }

  Future<void> _askLeave() async {
    final choice = await showLeaveSheet(context);
    if (!mounted || choice == null) return;
    if (choice == LeaveChoice.save) {
      if (await _vm.save() && mounted) context.pop();
    } else {
      // 프로필 설정이 이 VM을 살려 두고 있어도 버린 바뀜이 남지 않게 먼저 되돌린다.
      _vm.discard();
      context.pop();
    }
  }

  Future<void> _save() async {
    if (await _vm.save() && mounted) context.pop();
  }

  Future<void> _fromInstagram({int? replaceIndex}) async {
    final state = ref.read(featuredPostsViewModelProvider).value;
    if (state == null) return;
    if (!state.instagramConnected) {
      // 연동하지 않았으면 고르기 대신 연동 화면이 열린다(설계 7.2).
      await context.push(AppRoutes.creatorInstagram);
      if (mounted) await _vm.refreshInstagram();
      return;
    }
    final drafts = await context.push<List<FeaturedPost>>(
      AppRoutes.creatorFeaturedPostsPick,
      extra: replaceIndex != null,
    );
    if (!mounted || drafts == null || drafts.isEmpty) return;
    if (replaceIndex != null) {
      _vm.replaceAt(replaceIndex, drafts.first);
    } else {
      _vm.addAll(drafts);
    }
  }

  Future<void> _fromGallery({int? replaceIndex}) async {
    // 사진과 영상을 한 사진첩에서 고른다. 사진은 서버 한도(5MB)를 넘지 않게 고르는 쪽에서 긴 변 2048·품질 85로 줄이고, 영상은
    // 다음 화면이 열리면서 올리기 좋게 줄인다.
    final media = await ref
        .read(mediaPickerProvider)
        .pickFromGallery(
          allowVideo: true,
          maxPhotoSide: FeaturedPostLimits.photoMaxSide,
          photoQuality: FeaturedPostLimits.photoQuality,
        );
    if (!mounted || media == null) return;
    final post = await context.push<FeaturedPost>(
      AppRoutes.creatorFeaturedPostsCompose,
      extra: media,
    );
    if (!mounted || post == null) return;
    if (replaceIndex != null) {
      _vm.replaceAt(replaceIndex, post);
    } else {
      _vm.addAll([post]);
    }
  }

  /// 블로그에서 고르기(설계 5-2.2). 아이디가 없으면 안내 시트, 본인 확인 전이면 확인 화면, 확인됐으면 가져오기 화면.
  /// 확인 화면은 확인된 뒤 가져오기 화면을 열고 거기서 받은 결과([BlogPhotoImport])를 그대로 돌려주므로 두 길의
  /// 결과를 같게 다룬다. 서버가 받지 못한 사진이 있으면 아래 안내로 알린다.
  Future<void> _fromBlog({int? replaceIndex}) async {
    final state = ref.read(featuredPostsViewModelProvider).value;
    if (state == null || _blogBusy) return;
    setState(() => _blogBusy = true);
    final entry = await _vm.blogEntry();
    if (!mounted) return;
    setState(() => _blogBusy = false);
    if (entry == null) return;
    final route = FeaturedPostsPage.routeFor(entry);
    if (route == null) {
      if (await showBlogIdSheet(context) == true && mounted) _editProfile();
      return;
    }
    final result = await context.push<Object?>(
      route,
      extra: replaceIndex != null ? 1 : state.remaining,
    );
    if (!mounted || result is! BlogPhotoImport) return;
    _vm.addFromBlog(result, replaceIndex: replaceIndex);
  }

  Future<void> _openSheet(int index) async {
    setState(() => _openedIndex = index);
    final action = await showPostSheet(
      context,
      number: index + 1,
      canMoveToFront: index > 0,
    );
    if (!mounted) return;
    setState(() => _openedIndex = null);
    switch (action) {
      case PostSheetAction.replaceFromInstagram:
        await _fromInstagram(replaceIndex: index);
      case PostSheetAction.replaceFromGallery:
        await _fromGallery(replaceIndex: index);
      case PostSheetAction.replaceFromBlog:
        await _fromBlog(replaceIndex: index);
      case PostSheetAction.moveToFront:
        _vm.moveToFront(index);
      case PostSheetAction.remove:
        _vm.removeAt(index);
      case null:
        break;
    }
  }

  Future<void> _showHowTo() => showHowToSheet(context);

  /// 이미 만든 프로필을 같은 C1 화면에서 고친다. 저장하면 이 화면으로 돌아온다.
  void _editProfile() => context.push(AppRoutes.creatorProfileEdit);

  @override
  Widget build(BuildContext context) {
    // 저장·가져오기 실패 문구는 토스트로 띄운다. 뷰모델이 시도를 시작할 때 error를 비우므로 같은 문구가 또 나도 매번 뜬다.
    // 한도를 넘는 줄 안내(hiddenPostHint)는 실패가 아니라 저장하기 전에 할 일이라 단추 위에 그대로 둔다.
    ref.listen(featuredPostsViewModelProvider, (prev, next) {
      final error = next.value?.error;
      if (error == null || error == FeaturedPostsText.hiddenPostHint) return;
      if (error != prev?.value?.error) showCoraToast(context, error);
    });
    final async = ref.watch(featuredPostsViewModelProvider);
    final value = async.value;
    final personalRejected = ref.watch(instagramPersonalAccountProvider);

    return PopScope(
      canPop: !(value?.dirty ?? false),
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _askLeave();
      },
      child: Scaffold(
        body: SafeArea(
          bottom: false,
          child: switch (async) {
            AsyncData(:final value) => _Body(
              state: value,
              personal: !value.instagramConnected && personalRejected,
              openedIndex: _openedIndex,
              onBack: _back,
              onTapPost: _openSheet,
              onReorder: _vm.reorder,
              onSave: _save,
              onFromInstagram: _fromInstagram,
              onFromGallery: _fromGallery,
              onFromBlog: _blogBusy ? null : _fromBlog,
              onHowTo: _showHowTo,
              onEditProfile: _editProfile,
            ),
            AsyncError() => Column(
              children: [
                CoraPageHeader(extent: 64, onBack: _back),
                Expanded(
                  child: CoraStateView.loadFailed(
                    title: FeaturedPostsText.loadFailed,
                    onRetry: () =>
                        ref.invalidate(featuredPostsViewModelProvider),
                  ),
                ),
              ],
            ),
            _ => Column(
              children: [
                CoraPageHeader(extent: 64, onBack: _back),
                const Expanded(child: CoraStateView.loading()),
              ],
            ),
          },
        ),
      ),
    );
  }
}

class _Body extends StatelessWidget {
  const _Body({
    required this.state,
    required this.personal,
    required this.openedIndex,
    required this.onBack,
    required this.onTapPost,
    required this.onReorder,
    required this.onSave,
    required this.onFromInstagram,
    required this.onFromGallery,
    required this.onFromBlog,
    required this.onHowTo,
    required this.onEditProfile,
  });

  final FeaturedPostsState state;
  final bool personal;
  final int? openedIndex;
  final VoidCallback onBack;
  final ValueChanged<int> onTapPost;
  final void Function(int from, int to) onReorder;
  final VoidCallback onSave;
  final Future<void> Function({int? replaceIndex}) onFromInstagram;
  final Future<void> Function({int? replaceIndex}) onFromGallery;

  /// 서버에 확인 상태를 묻는 중에는 null(눌리지 않음).
  final Future<void> Function({int? replaceIndex})? onFromBlog;
  final VoidCallback onHowTo;
  final VoidCallback onEditProfile;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final items = state.items;
    final bottom = math.max(32.0, MediaQuery.viewPaddingOf(context).bottom);
    final canAdd = items.length < FeaturedPostLimits.maxPosts;
    final dirty = state.dirty;
    final busy = state.saving;
    // 한도를 넘는 줄이 남아 있는 동안은 저장할 수 없다(서버도 400). 하나를 빼면 켜진다.
    final canSave = !busy && !state.hasHidden;

    Widget hint() {
      if (items.isEmpty) {
        return Padding(
          padding: const EdgeInsets.fromLTRB(24, 14, 24, 0),
          child: Text(
            FeaturedPostsText.emptyHint,
            textAlign: TextAlign.center,
            style: CoraTextStyles.fieldLabel.copyWith(color: c.textSecondary),
          ),
        );
      }
      // 개인 계정 화면(캔버스 M19G6Personal)에는 끌기 안내가 없다. 안내 상자가 자리를 차지해서다.
      if (items.length < 2 || personal) return const SizedBox.shrink();
      return Padding(
        padding: const EdgeInsets.fromLTRB(24, 12, 24, 0),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          spacing: 6,
          children: [
            FeaturedPostIcon(
              FeaturedPostGlyph.grip,
              size: 16,
              color: c.textSecondary,
            ),
            Flexible(
              child: Text(
                FeaturedPostsText.reorderHint,
                textAlign: TextAlign.center,
                style: CoraTextStyles.fieldLabel.copyWith(
                  color: c.textSecondary,
                ),
              ),
            ),
          ],
        ),
      );
    }

    // 블로그에서 고르기는 기존 두 줄 아래 같은 모양의 세 번째 줄이다(설계 5-2.8). 인스타 연동과 상관없다.
    final blogButton = FeaturedPostButton(
      label: FeaturedPostsText.fromBlog,
      glyph: FeaturedPostGlyph.blog,
      onPressed: busy || onFromBlog == null ? null : onFromBlog,
    );

    // 저장하기가 위에 있으면 고르기 버튼은 보조 버튼 한 줄로 내려앉는다(캔버스 밖).
    final sourceButtons = <Widget>[
      if (canAdd && personal) ...[
        FeaturedPostButton(
          label: FeaturedPostsText.fromGallery,
          glyph: FeaturedPostGlyph.gallery,
          hot: !dirty,
          onPressed: busy ? null : onFromGallery,
        ),
        // 방법 안내는 원래 자리(사진첩 바로 아래)에 두고 블로그 줄은 그 아래에 더한다(기존 자리 불변).
        FeaturedPostButton(
          label: FeaturedPostsText.personalHowTo,
          onPressed: onHowTo,
        ),
        blogButton,
      ] else if (canAdd && !dirty) ...[
        FeaturedPostButton(
          label: FeaturedPostsText.fromInstagram,
          glyph: FeaturedPostGlyph.instagram,
          iconStroke: 2.2,
          hot: true,
          onPressed: onFromInstagram,
        ),
        FeaturedPostButton(
          label: FeaturedPostsText.fromGallery,
          glyph: FeaturedPostGlyph.gallery,
          onPressed: onFromGallery,
        ),
        blogButton,
      ] else if (canAdd) ...[
        Row(
          spacing: 8,
          children: [
            Expanded(
              child: FeaturedPostButton(
                label: FeaturedPostsText.fromInstagram,
                glyph: FeaturedPostGlyph.instagram,
                onPressed: busy ? null : onFromInstagram,
              ),
            ),
            Expanded(
              child: FeaturedPostButton(
                label: FeaturedPostsText.fromGallery,
                glyph: FeaturedPostGlyph.gallery,
                onPressed: busy ? null : onFromGallery,
              ),
            ),
          ],
        ),
        blogButton,
      ],
    ];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        CoraPageHeader(
          extent: 64,
          title: FeaturedPostsText.title,
          onBack: onBack,
          trailing: Padding(
            padding: const EdgeInsets.only(right: 8),
            child: Text(
              FeaturedPostsText.counter(items.length),
              style: CoraTextStyles.meta.copyWith(color: c.textSecondary),
            ),
          ),
        ),
        Expanded(
          // 글자 링크가 맨 아래에 놓이도록 내용이 짧을 때는 화면 높이만큼 늘려 아래로 붙이고, 길면 함께 스크롤한다.
          child: LayoutBuilder(
            builder: (context, box) => SingleChildScrollView(
              padding: const EdgeInsets.only(bottom: 16),
              child: ConstrainedBox(
                constraints: BoxConstraints(minHeight: box.maxHeight - 16),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        if (personal)
                          const Padding(
                            padding: EdgeInsets.symmetric(horizontal: 16),
                            child: PersonalAccountNotice(),
                          )
                        else
                          Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 24),
                            child: Text(
                              FeaturedPostsText.intro,
                              style: CoraTextStyles.meta.copyWith(
                                height: 1.5,
                                color: c.textSecondary,
                              ),
                            ),
                          ),
                        Padding(
                          padding: EdgeInsets.fromLTRB(
                            16,
                            personal ? 12 : 14,
                            16,
                            0,
                          ),
                          child: FeaturedPostGrid(
                            items: items,
                            selectedIndex: openedIndex,
                            cellHeight: personal
                                ? FeaturedPostGrid.personalCellHeight
                                : FeaturedPostGrid.defaultCellHeight,
                            onTap: onTapPost,
                            onReorder: onReorder,
                          ),
                        ),
                        hint(),
                      ],
                    ),
                    _EditProfileLink(onTap: onEditProfile),
                  ],
                ),
              ),
            ),
          ),
        ),
        Padding(
          padding: EdgeInsets.fromLTRB(16, 0, 16, bottom),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 8,
            children: [
              if (state.error == FeaturedPostsText.hiddenPostHint)
                Padding(
                  padding: const EdgeInsets.only(bottom: 4),
                  child: Semantics(
                    liveRegion: true,
                    child: Text(
                      state.error!,
                      textAlign: TextAlign.center,
                      style: CoraTextStyles.meta.copyWith(color: c.text),
                    ),
                  ),
                ),
              if (dirty)
                CoraPrimaryButton(
                  label: FeaturedPostsText.save,
                  look: CoraPrimaryButtonLook.accent,
                  onPressed: canSave ? onSave : null,
                ),
              ...sourceButtons,
            ],
          ),
        ),
      ],
    );
  }
}

/// 화면 맨 아래의 글자 링크 `프로필 고치기`(캔버스 밖). 버튼이 아니라 글자라서 보조 글자색에 밑줄만 둔다. 누르는 자리는
/// 높이 44를 지킨다.
class _EditProfileLink extends StatelessWidget {
  const _EditProfileLink({required this.onTap});

  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Padding(
      padding: const EdgeInsets.only(top: 16),
      child: Semantics(
        container: true,
        button: true,
        link: true,
        label: FeaturedPostsText.editProfile,
        onTap: onTap,
        child: ExcludeSemantics(
          child: CoraPressable(
            onTap: onTap,
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 44),
              child: Center(
                child: Text(
                  FeaturedPostsText.editProfile,
                  textAlign: TextAlign.center,
                  style: CoraTextStyles.meta.copyWith(
                    color: c.textSecondary,
                    decoration: TextDecoration.underline,
                    decorationColor: c.textSecondary,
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
