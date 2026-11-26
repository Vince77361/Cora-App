import 'package:go_router/go_router.dart';

import '../demo_paths.dart';
import 'blog_pick_page.dart';
import 'blog_verify_page.dart';
import 'creator_profile_page.dart';
import 'creator_view_page.dart';
import 'escrow_page.dart';
import 'featured_posts_page.dart';
import 'instagram_page.dart';
import 'offer_inbox_page.dart';
import 'profile_page.dart';
import 'reels_page.dart';
import 'store_collab_page.dart';
import 'upload_page.dart';

/// 이 묶음의 시연 화면 경로. 묶음을 맡은 작업자만 고친다.
final List<RouteBase> g4Routes = <RouteBase>[
  GoRoute(
    path: DemoPaths.offerInbox,
    builder: (_, _) => const OfferInboxPage(),
  ),
  GoRoute(path: DemoPaths.escrow, builder: (_, _) => const EscrowPage()),
  GoRoute(path: DemoPaths.upload, builder: (_, _) => const UploadPage()),
  GoRoute(path: DemoPaths.profile, builder: (_, _) => const ProfilePage()),
  GoRoute(path: DemoPaths.instagram, builder: (_, _) => const InstagramPage()),
  GoRoute(
    path: DemoPaths.creatorView,
    builder: (_, _) => const CreatorViewPage(),
  ),
  GoRoute(path: DemoPaths.reels, builder: (_, _) => const ReelsPage()),
  GoRoute(
    path: DemoPaths.storeCollab,
    builder: (_, _) => const StoreCollabPage(),
  ),
  // 11/23 회의 (나) 탐색·프로필의 시연 전용 화면.
  GoRoute(
    path: DemoPaths.featuredPosts,
    builder: (_, _) => const FeaturedPostsPage(),
  ),
  GoRoute(
    path: DemoPaths.blogVerify,
    builder: (_, _) => const BlogVerifyPage(),
  ),
  GoRoute(path: DemoPaths.blogPick, builder: (_, _) => const BlogPickPage()),
  GoRoute(
    path: DemoPaths.creatorProfile,
    builder: (_, _) => const CreatorProfilePage(),
  ),
];
