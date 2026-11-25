import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../blog_import/presentation/blog_import_text.dart';
import '../featured_posts_text.dart';
import 'featured_post_buttons.dart';
import 'featured_post_sheet_frame.dart';

/// 블로그 아이디 없이 `블로그에서 고르기`를 눌렀을 때의 안내(설계 5-2.8, 캔버스 밖). `프로필 고치기`를 누르면 true로
/// 닫히고, 시트 밖을 누르면 null이다. 고치는 곳은 화면 맨 아래 `프로필 고치기` 링크와 같다.
Future<bool?> showBlogIdSheet(BuildContext context) =>
    showFeaturedPostSheet<bool>(
      context,
      builder: (context) => const BlogIdSheet(),
    );

class BlogIdSheet extends StatelessWidget {
  const BlogIdSheet({super.key});

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final bottom = math.max(32.0, MediaQuery.viewPaddingOf(context).bottom);
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 28, 16, bottom),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 8),
            child: Semantics(
              header: true,
              child: Text(
                BlogImportText.noBlogId,
                style: CoraTextStyles.bodyLarge.copyWith(color: c.text),
              ),
            ),
          ),
          const SizedBox(height: 20),
          FeaturedPostButton(
            label: FeaturedPostsText.editProfile,
            hot: true,
            onPressed: () => Navigator.of(context).pop(true),
          ),
        ],
      ),
    );
  }
}
