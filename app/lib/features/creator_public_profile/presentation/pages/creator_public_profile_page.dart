import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/browser/in_app_browser.dart';
import '../../../../core/browser/openable_link.dart';
import '../../../../core/navigation/app_routes.dart';
import '../../../../core/text/count_and_date_labels.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_network_photo.dart';
import '../../../../core/ui/cora_page_header.dart';
import '../../../../core/ui/cora_primary_button.dart';
import '../../../../core/ui/cora_secondary_button.dart';
import '../../../../core/ui/cora_state_view.dart';
import '../../../offers/presentation/pages/send_offer_page.dart';
import '../../domain/creator_public_profile.dart';
import '../creator_public_profile_text.dart';
import '../viewmodels/creator_public_profile_view_model.dart';

/// 사장님이 보는 크리에이터 프로필(B5, `/store/creators/:id`). 크리에이터가 공개한 정보만 보이고 협업 성과 숫자는
/// 없다. 아래 고정 `제안하기`가 그 크리에이터를 받는 사람으로 채운 오퍼 작성(A5)을 연다.
class CreatorPublicProfilePage extends ConsumerStatefulWidget {
  const CreatorPublicProfilePage({super.key, required this.creatorId});

  final String creatorId;

  @override
  ConsumerState<CreatorPublicProfilePage> createState() =>
      _CreatorPublicProfilePageState();
}

class _CreatorPublicProfilePageState
    extends ConsumerState<CreatorPublicProfilePage> {
  bool _blogFailed = false;

  CreatorPublicProfileViewModel get _vm => ref.read(
    creatorPublicProfileViewModelProvider(widget.creatorId).notifier,
  );

  void _back() {
    if (context.canPop()) {
      context.pop();
    } else {
      context.go(AppRoutes.storeDiscover);
    }
  }

  /// 서버가 준 주소를 그대로 믿지 않고 한 번 더 검사한 뒤 앱 안 브라우저로 연다. 닫으면(`완료`) 이 화면으로 돌아온다.
  Future<void> _openBlog(Uri url) async {
    final opened = await ref.read(inAppBrowserProvider).open(url);
    if (!mounted) return;
    setState(() => _blogFailed = !opened);
  }

  void _propose(CreatorPublicProfile profile) => context.push(
    AppRoutes.storeOfferNew(profile.creatorId),
    extra: SendOfferArgs.forCreator(
      userId: profile.creatorId,
      displayName: profile.displayName,
      contentFocus: profile.contentFocus,
      photoUrl: profile.photoUrl,
    ),
  );

  @override
  Widget build(BuildContext context) {
    final async = ref.watch(
      creatorPublicProfileViewModelProvider(widget.creatorId),
    );
    final state = async.value;
    final profile = state?.profile;

    final Widget body;
    if (profile != null) {
      body = _Loaded(
        profile: profile,
        blog: allowedBlogUrl(profile.blogUrl),
        blogFailed: _blogFailed,
        onOpenBlog: _openBlog,
        onPropose: () => _propose(profile),
      );
    } else if (state != null) {
      // 볼 수 없는 크리에이터. 다시 시도해도 같아서 단추 없이 안내만 한다.
      body = const Padding(
        padding: EdgeInsets.only(top: 16),
        child: CoraStateView.empty(title: CreatorPublicProfileText.notFound),
      );
    } else if (async.hasError) {
      body = Padding(
        padding: const EdgeInsets.only(top: 16),
        child: CoraStateView.loadFailed(
          title: CreatorPublicProfileText.loadFailed,
          onRetry: _vm.reload,
        ),
      );
    } else {
      body = const Padding(
        padding: EdgeInsets.only(top: 16),
        child: CoraStateView.loading(),
      );
    }

    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            CoraPageHeader(
              title: CreatorPublicProfileText.title,
              onBack: _back,
            ),
            Expanded(child: body),
          ],
        ),
      ),
    );
  }
}

class _Loaded extends StatelessWidget {
  const _Loaded({
    required this.profile,
    required this.blog,
    required this.blogFailed,
    required this.onOpenBlog,
    required this.onPropose,
  });

  final CreatorPublicProfile profile;

  /// 열어도 되는 블로그 주소. 없거나 허용하지 않는 주소면 null이라 블로그 칸을 그리지 않는다.
  final Uri? blog;
  final bool blogFailed;
  final ValueChanged<Uri> onOpenBlog;
  final VoidCallback onPropose;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final region = CreatorPublicProfileText.region(
      nationwide: profile.nationwide,
      sido: profile.regionSido,
      sigungu: profile.regionSigungu,
    );
    final info = creatorInfoLine(profile.contentFocus, profile.followers);
    final handle = (profile.instagramHandle ?? '').trim();
    final bio = (profile.bio ?? '').trim();
    final bottom = MediaQuery.viewPaddingOf(context).bottom;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Expanded(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(24, 8, 24, 24),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.center,
                  spacing: 16,
                  children: [
                    Semantics(
                      image: true,
                      label: CreatorPublicProfileText.photoLabel(
                        profile.displayName,
                      ),
                      child: ExcludeSemantics(
                        child: ClipOval(
                          child: SizedBox.square(
                            dimension: 72,
                            child: CoraNetworkPhoto(
                              url: profile.photoUrl,
                              background: c.creatorPhotoPlaceholder,
                            ),
                          ),
                        ),
                      ),
                    ),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        spacing: 2,
                        children: [
                          Semantics(
                            header: true,
                            child: Text(
                              profile.displayName,
                              style: CoraTextStyles.title.copyWith(
                                color: c.text,
                              ),
                            ),
                          ),
                          if (handle.isNotEmpty)
                            Text(
                              '@$handle',
                              style: CoraTextStyles.bodySmall.copyWith(
                                color: c.textSecondary,
                              ),
                            ),
                          if (info.isNotEmpty)
                            Text(
                              info,
                              style: CoraTextStyles.bodySmall.copyWith(
                                color: c.textSecondary,
                              ),
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
                if (region.isNotEmpty) ...[
                  const SizedBox(height: 16),
                  Text(
                    region,
                    style: CoraTextStyles.bodySmall.copyWith(color: c.text),
                  ),
                ],
                if (profile.tags.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      for (final tag in profile.tags) _TagPill(label: '#$tag'),
                    ],
                  ),
                ],
                const SizedBox(height: 28),
                _SectionTitle(CreatorPublicProfileText.bioTitle),
                const SizedBox(height: 8),
                Text(
                  bio.isEmpty ? CreatorPublicProfileText.bioEmpty : bio,
                  style: CoraTextStyles.body.copyWith(
                    color: bio.isEmpty ? c.textSecondary : c.text,
                  ),
                ),
                if (profile.posts.isNotEmpty) ...[
                  const SizedBox(height: 28),
                  _SectionTitle(CreatorPublicProfileText.postsTitle),
                  const SizedBox(height: 12),
                  for (final (i, post) in profile.posts.indexed)
                    Padding(
                      padding: EdgeInsets.only(top: i == 0 ? 0 : 20),
                      child: _PostTile(number: i + 1, post: post),
                    ),
                ],
                if (blog != null) ...[
                  const SizedBox(height: 28),
                  Semantics(
                    container: true,
                    button: true,
                    excludeSemantics: true,
                    label: CreatorPublicProfileText.blogButton,
                    hint: CreatorPublicProfileText.blogHint,
                    onTap: () => onOpenBlog(blog!),
                    child: CoraSecondaryButton(
                      label: CreatorPublicProfileText.blogButton,
                      onPressed: () => onOpenBlog(blog!),
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    CreatorPublicProfileText.blogNote,
                    style: CoraTextStyles.meta.copyWith(color: c.textSecondary),
                  ),
                  if (blogFailed)
                    Padding(
                      padding: const EdgeInsets.only(top: 6),
                      // 열지 못했다는 말은 화면이 바뀌지 않아도 스크린 리더가 바로 읽게 한다.
                      child: Semantics(
                        liveRegion: true,
                        child: Text(
                          CreatorPublicProfileText.blogFailed,
                          style: CoraTextStyles.meta.copyWith(color: c.text),
                        ),
                      ),
                    ),
                ],
              ],
            ),
          ),
        ),
        Padding(
          padding: EdgeInsets.fromLTRB(16, 8, 16, bottom + 16),
          child: CoraPrimaryButton(
            label: CreatorPublicProfileText.propose,
            look: CoraPrimaryButtonLook.accent,
            onPressed: onPropose,
          ),
        ),
      ],
    );
  }
}

class _SectionTitle extends StatelessWidget {
  const _SectionTitle(this.text);

  final String text;

  @override
  Widget build(BuildContext context) => Semantics(
    header: true,
    child: Text(
      text,
      style: CoraTextStyles.heading.copyWith(color: context.colors.text),
    ),
  );
}

class _TagPill extends StatelessWidget {
  const _TagPill({required this.label});

  final String label;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: BorderRadius.circular(CoraRadius.pill),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
        child: Text(label, style: CoraTextStyles.label.copyWith(color: c.text)),
      ),
    );
  }
}

/// 대표 게시물 한 장: 사진(4:5)과 아래 한 줄. 스크린 리더에는 `{n}번 게시물, {한 줄}` 하나로 읽힌다.
class _PostTile extends StatelessWidget {
  const _PostTile({required this.number, required this.post});

  final int number;
  final ProfilePost post;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final caption = (post.caption ?? '').trim();
    return Semantics(
      container: true,
      image: true,
      label: CreatorPublicProfileText.postLabel(number, post.caption),
      child: ExcludeSemantics(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 8,
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(CoraRadius.lg),
              child: AspectRatio(
                aspectRatio: 4 / 5,
                child: CoraNetworkPhoto(
                  url: post.photoUrl,
                  background: c.photoPlaceholder,
                ),
              ),
            ),
            if (caption.isNotEmpty)
              Text(
                caption,
                style: CoraTextStyles.bodySmall.copyWith(color: c.text),
              ),
          ],
        ),
      ),
    );
  }
}
