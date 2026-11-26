import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../../../core/theme/cora_colors.dart';
import '../../../core/theme/cora_text_styles.dart';
import '../../../core/ui/cora_page_header.dart';
import '../../../core/ui/cora_primary_button.dart';
import '../../featured_posts/domain/featured_post.dart';
import '../../featured_posts/presentation/featured_posts_text.dart';
import '../../featured_posts/presentation/widgets/featured_post_buttons.dart';
import '../../featured_posts/presentation/widgets/featured_post_icon.dart';
import '../../featured_posts/presentation/widgets/leave_sheet.dart';
import '../../featured_posts/presentation/widgets/post_row.dart';
import '../../featured_posts/presentation/widgets/post_sheet.dart';
import '../shared/demo_discovery_profile.dart';
import '../shared/demo_ui.dart';

/// 대표 게시물 · 크리에이터 (시연 전용 화면, 캔버스 파일 없음).
///
/// 11/23 회의 (나) 설계 3장(한도 3)·2.3(`프로필 고치기`)·5-2.8(`블로그에서 고르기`)의 화면이다. 실제 앱
/// `FeaturedPostsPage`의 구성(안내 → 번호 격자 → 끌기 안내 → `프로필 고치기`, 아래 고르기 버튼)을 옮기고, 격자·버튼·
/// 줄 시트는 실제 앱 위젯(`FeaturedPostGrid`, `FeaturedPostButton`, `showPostSheet`)을 그대로 쓴다.
///
/// 서버가 없으므로 값은 [demoFeaturedPosts]에 두고 `저장하기`는 바로 성공한 것으로 본다. 처음에는 게시물이 두 개라
/// 한 칸이 비어 있어 `블로그에서 고르기` → 본인 확인 → 가져오기로 3 / 3을 채우는 흐름을 보일 수 있다.
class FeaturedPostsPage extends StatefulWidget {
  const FeaturedPostsPage({super.key});

  @override
  State<FeaturedPostsPage> createState() => _FeaturedPostsPageState();
}

class _FeaturedPostsPageState extends State<FeaturedPostsPage> {
  /// 시트가 열려 있는 동안 라임 고리를 두를 칸.
  int? _openedIndex;

  /// 시연 사진의 바이트(격자가 미리보기 바이트로 그린다).
  final Map<String, Uint8List> _bytes = {};

  @override
  void initState() {
    super.initState();
    demoFeaturedPosts.addListener(_loadBytes);
    _loadBytes();
  }

  @override
  void dispose() {
    demoFeaturedPosts.removeListener(_loadBytes);
    super.dispose();
  }

  void _loadBytes() {
    for (final post in demoFeaturedPosts.value) {
      if (_bytes.containsKey(post.asset)) continue;
      demoAssetBytes(post.asset).then(
        (bytes) {
          if (mounted) setState(() => _bytes[post.asset] = bytes);
        },
        // 읽지 못하면 실제 앱의 사진 자리처럼 빈 칸으로 둔다.
        onError: (Object _) {},
      );
    }
  }

  // 시연은 인스타·사진첩 고르기에서 이 화면으로 결과를 받지 않는다. 캔버스 B3·B6 화면으로 가기만 하므로 줄 시트의
  // `인스타에서 골라 교체`·`사진첩에서 골라 교체`도 같은 화면을 열 뿐 칸을 바꾸지 않는다.
  void _fromInstagram() => demoGo(context, 'NInstagram.dc.html');

  void _fromGallery() => demoGo(context, 'NUpload.dc.html');

  /// 블로그에서 고르기(설계 5-2.2): 본인 확인 전이면 확인 화면, 확인했으면 가져오기 화면.
  void _fromBlog({int? replaceIndex}) {
    demoBlogReplaceIndex.value = replaceIndex;
    demoGo(
      context,
      demoBlogVerified.value ? 'NBlogPick.dc.html' : 'NBlogVerify.dc.html',
    );
  }

  void _save() {
    demoFeaturedSaved.value = demoFeaturedPosts.value;
    demoBack(context, fallback: 'NProfile.dc.html');
  }

  bool get _dirty =>
      !listEquals(demoFeaturedPosts.value, demoFeaturedSaved.value);

  /// 뒤로(머리 단추·시스템 뒤로). 바뀐 것이 있으면 실제 앱처럼 저장 여부를 묻는다: `저장`은 저장하고 나가고,
  /// `저장 안 함`은 마지막으로 저장한 것으로 되돌리고 나간다. 시트 밖을 누르면 화면에 머문다.
  Future<void> _back() async {
    if (!_dirty) return demoBack(context, fallback: 'NProfile.dc.html');
    final choice = await showLeaveSheet(context);
    if (!mounted || choice == null) return;
    if (choice == LeaveChoice.save) return _save();
    demoFeaturedPosts.value = demoFeaturedSaved.value;
    demoBack(context, fallback: 'NProfile.dc.html');
  }

  void _reorder(int from, int to) {
    final next = [...demoFeaturedPosts.value];
    final post = next.removeAt(from);
    next.insert(to, post);
    demoFeaturedPosts.value = List.unmodifiable(next);
  }

  void _removeAt(int index) {
    final next = [...demoFeaturedPosts.value]..removeAt(index);
    demoFeaturedPosts.value = List.unmodifiable(next);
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
        _fromInstagram();
      case PostSheetAction.replaceFromGallery:
        _fromGallery();
      case PostSheetAction.replaceFromBlog:
        _fromBlog(replaceIndex: index);
      case PostSheetAction.moveToFront:
        _reorder(index, 0);
      case PostSheetAction.remove:
        _removeAt(index);
      case null:
        break;
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: Listenable.merge([demoFeaturedPosts, demoFeaturedSaved]),
      builder: (context, _) => _body(context),
    );
  }

  Widget _body(BuildContext context) {
    final c = context.colors;
    final posts = demoFeaturedPosts.value;
    final items = [for (final p in posts) p.toFeatured(_bytes[p.asset])];
    final bottom = math.max(32.0, MediaQuery.viewPaddingOf(context).bottom);
    final canAdd = items.length < FeaturedPostLimits.maxPosts;
    final dirty = _dirty;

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
      if (items.length < 2) return const SizedBox.shrink();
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

    // 블로그에서 고르기는 기존 두 줄 아래 같은 모양의 세 번째 줄이다(설계 5-2.8).
    final blogButton = FeaturedPostButton(
      label: FeaturedPostsText.fromBlog,
      glyph: FeaturedPostGlyph.blog,
      onPressed: _fromBlog,
    );

    // 실제 앱과 같다: 저장하기가 위에 있으면 고르기 버튼은 보조 버튼 한 줄로 내려앉고, 3 / 3이면 고르기 버튼이 없다.
    final sourceButtons = <Widget>[
      if (canAdd && !dirty) ...[
        FeaturedPostButton(
          label: FeaturedPostsText.fromInstagram,
          glyph: FeaturedPostGlyph.instagram,
          iconStroke: 2.2,
          hot: true,
          onPressed: _fromInstagram,
        ),
        FeaturedPostButton(
          label: FeaturedPostsText.fromGallery,
          glyph: FeaturedPostGlyph.gallery,
          onPressed: _fromGallery,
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
                onPressed: _fromInstagram,
              ),
            ),
            Expanded(
              child: FeaturedPostButton(
                label: FeaturedPostsText.fromGallery,
                glyph: FeaturedPostGlyph.gallery,
                onPressed: _fromGallery,
              ),
            ),
          ],
        ),
        blogButton,
      ],
    ];

    return PopScope(
      canPop: !dirty,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _back();
      },
      child: DemoFrame(
        background: c.background,
        children: [
          Positioned.fill(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                CoraPageHeader(
                  extent: 64,
                  title: FeaturedPostsText.title,
                  onBack: _back,
                  trailing: Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: Text(
                      FeaturedPostsText.counter(items.length),
                      style: CoraTextStyles.meta.copyWith(
                        color: c.textSecondary,
                      ),
                    ),
                  ),
                ),
                Expanded(
                  // 글자 링크가 맨 아래에 놓이도록 내용이 짧을 때는 화면 높이만큼 늘린다(실제 앱과 같다).
                  child: LayoutBuilder(
                    builder: (context, box) => SingleChildScrollView(
                      padding: const EdgeInsets.only(bottom: 16),
                      child: ConstrainedBox(
                        constraints: BoxConstraints(
                          minHeight: math.max(0, box.maxHeight - 16),
                        ),
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Padding(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 24,
                                  ),
                                  child: Text(
                                    FeaturedPostsText.intro,
                                    style: CoraTextStyles.meta.copyWith(
                                      height: 1.5,
                                      color: c.textSecondary,
                                    ),
                                  ),
                                ),
                                Padding(
                                  padding: const EdgeInsets.fromLTRB(
                                    16,
                                    14,
                                    16,
                                    0,
                                  ),
                                  child: FeaturedPostGrid(
                                    items: items,
                                    selectedIndex: _openedIndex,
                                    onTap: _openSheet,
                                    onReorder: _reorder,
                                  ),
                                ),
                                hint(),
                              ],
                            ),
                            _EditProfileLink(
                              onTap: () =>
                                  demoGo(context, 'NEditProfile.dc.html'),
                            ),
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
                      if (dirty)
                        CoraPrimaryButton(
                          label: FeaturedPostsText.save,
                          look: CoraPrimaryButtonLook.accent,
                          onPressed: _save,
                        ),
                      ...sourceButtons,
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// 화면 맨 아래의 글자 링크 `프로필 고치기`(실제 앱 `_EditProfileLink`와 같은 모양). 누르는 자리는 높이 44.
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
        child: ExcludeSemantics(
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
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
