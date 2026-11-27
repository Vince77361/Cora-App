import 'package:flutter/material.dart';

import '../../../core/text/count_and_date_labels.dart';
import '../../../core/theme/cora_colors.dart';
import '../../../core/theme/cora_shapes.dart';
import '../../../core/theme/cora_text_styles.dart';
import '../../../core/ui/cora_page_header.dart';
import '../../../core/ui/cora_primary_button.dart';
import '../../../core/ui/cora_secondary_button.dart';
import '../../creator_public_profile/presentation/creator_public_profile_text.dart';
import '../shared/demo_discovery_profile.dart';
import '../shared/demo_ui.dart';

/// 사장님이 보는 크리에이터 프로필 (시연 전용 화면, 캔버스 파일 없음).
///
/// 11/23 회의 (나) 설계 4.3의 화면이다. 실제 앱 `CreatorPublicProfilePage`의 구성(사진·이름·@아이디·분야와 팔로워 →
/// 활동 지역 → 꼬리표 → 소개 → 대표 게시물 세로 4:5 → 블로그 보기와 안내, 아래 고정 `제안하기`)과 문구를 그대로
/// 옮겼다. 협업 성과 숫자(받은 좋아요·완료 협업)는 두지 않는다(Ruling 8). 사장님에게는 이 화면이 캔버스 B5를 대신한다.
///
/// 보이는 사람은 사장님이 누른 크리에이터다([demoCreatorProfilePick], A9·G2·B1이 정한다). 내용은 모두 고정된 시연
/// 자료([DemoCreators])다: 민의 옷장 기록은 B5 캔버스의 값과 크리에이터 쪽 대표 게시물(처음 두 개 + 블로그 한 장)을
/// 쓰고, 다른 사람도 사장님 화면의 이름·분야·팔로워에 맞춰 지역·꼬리표·소개·대표 게시물을 채운 시연 자료를 쓴다.
/// `블로그 보기`는 시연이라 열지 않는다.
class CreatorProfilePage extends StatefulWidget {
  const CreatorProfilePage({super.key});

  @override
  State<CreatorProfilePage> createState() => _CreatorProfilePageState();
}

class _CreatorProfilePageState extends State<CreatorProfilePage> {
  late final DemoCreator _creator;

  @override
  void initState() {
    super.initState();
    // 누른 사람은 한 번만 쓴다: 다른 길로 연 프로필이 앞에서 누른 사람으로 남지 않게.
    _creator = demoCreatorProfilePick.value;
    demoCreatorProfilePick.value = DemoCreators.minCloset;
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final p = _creator;
    final region = CreatorPublicProfileText.region(
      nationwide: p.nationwide,
      sido: p.sido,
      sigungu: p.sigungu,
    );
    final info = creatorInfoLine(p.focus, p.followers);
    final handle = (p.handle ?? '').trim();
    final bio = (p.bio ?? '').trim();
    final bottom = MediaQuery.viewPaddingOf(context).bottom;

    return DemoFrame(
      background: c.background,
      children: [
        Positioned.fill(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              CoraPageHeader(
                extent: 64,
                title: CreatorPublicProfileText.title,
                onBack: () => demoBack(context, fallback: 'NStoreHome.dc.html'),
              ),
              Expanded(
                child: SingleChildScrollView(
                  padding: const EdgeInsets.fromLTRB(24, 8, 24, 24),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        spacing: 16,
                        children: [
                          Semantics(
                            image: true,
                            label: CreatorPublicProfileText.photoLabel(p.name),
                            child: ExcludeSemantics(
                              child: ClipOval(
                                child: SizedBox.square(
                                  dimension: 72,
                                  child: ColoredBox(
                                    color: c.creatorPhotoPlaceholder,
                                    child: p.asset == null
                                        ? const SizedBox.expand()
                                        : DemoPhoto(
                                            p.asset!,
                                            x: p.photoX,
                                            y: p.photoY,
                                          ),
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
                                    p.name,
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
                          style: CoraTextStyles.bodySmall.copyWith(
                            color: c.text,
                          ),
                        ),
                      ],
                      if (p.tags.isNotEmpty) ...[
                        const SizedBox(height: 12),
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: [
                            for (final tag in p.tags) _TagPill(label: '#$tag'),
                          ],
                        ),
                      ],
                      const SizedBox(height: 28),
                      const _SectionTitle(CreatorPublicProfileText.bioTitle),
                      const SizedBox(height: 8),
                      Text(
                        bio.isEmpty ? CreatorPublicProfileText.bioEmpty : bio,
                        style: CoraTextStyles.body.copyWith(
                          color: bio.isEmpty ? c.textSecondary : c.text,
                        ),
                      ),
                      if (p.posts.isNotEmpty) ...[
                        const SizedBox(height: 28),
                        const _SectionTitle(
                          CreatorPublicProfileText.postsTitle,
                        ),
                        const SizedBox(height: 12),
                        for (final (i, post) in p.posts.indexed)
                          Padding(
                            padding: EdgeInsets.only(top: i == 0 ? 0 : 20),
                            child: _PostTile(number: i + 1, post: post),
                          ),
                      ],
                      if (p.hasBlog) ...[
                        const SizedBox(height: 28),
                        Semantics(
                          container: true,
                          button: true,
                          excludeSemantics: true,
                          label: CreatorPublicProfileText.blogButton,
                          hint: CreatorPublicProfileText.blogHint,
                          // 시연이라 블로그를 열지 않는다.
                          onTap: () {},
                          child: CoraSecondaryButton(
                            label: CreatorPublicProfileText.blogButton,
                            onPressed: () {},
                          ),
                        ),
                        const SizedBox(height: 8),
                        Text(
                          CreatorPublicProfileText.blogNote,
                          style: CoraTextStyles.meta.copyWith(
                            color: c.textSecondary,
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
                  // 실제 앱처럼 이 크리에이터에게 보내는 오퍼 작성(A5)을 연다.
                  onPressed: () => demoGo(context, 'NOffer.dc.html'),
                ),
              ),
            ],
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

/// 대표 게시물 한 장: 사진(4:5)과 아래 한 줄(실제 앱 `_PostTile`과 같은 모양·접근성 이름).
class _PostTile extends StatelessWidget {
  const _PostTile({required this.number, required this.post});

  final int number;
  final DemoPost post;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final caption = post.caption.trim();
    return Semantics(
      container: true,
      image: true,
      label: CreatorPublicProfileText.postLabel(number, caption),
      child: ExcludeSemantics(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 8,
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(CoraRadius.lg),
              child: AspectRatio(
                aspectRatio: 4 / 5,
                child: ColoredBox(
                  color: c.photoPlaceholder,
                  child: DemoPhoto(post.asset, x: post.x, y: post.y),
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
