import 'package:cora_api/api.dart' as api;

import '../../../core/network/api_error.dart';
import '../../featured_posts/domain/featured_post.dart';
import '../domain/blog_import_repository.dart';
import '../domain/blog_photo_import.dart';
import '../domain/blog_post_candidate.dart';
import '../domain/blog_verification.dart';

/// 생성된 API 클라이언트(`cora_api`)로 블로그 본인 확인과 사진 가져오기를 주고받는다. 생성된 타입은 이 파일 밖으로 내보내지 않는다.
class ApiBlogImportRepository implements BlogImportRepository {
  ApiBlogImportRepository(api.ApiClient client)
    : _blog = api.BlogImportApi(client);

  final api.BlogImportApi _blog;

  @override
  Future<BlogVerification> startVerification() =>
      _call(_blog.startBlogVerification);

  @override
  Future<BlogVerification> checkVerification() =>
      _call(_blog.checkBlogVerification);

  @override
  Future<List<BlogPostCandidate>> listPosts() async {
    try {
      final models = await _blog.listBlogPosts();
      if (models == null) {
        throw const BlogImportFailure(BlogImportFailureKind.other);
      }
      return [
        for (final m in models)
          BlogPostCandidate(
            title: m.title,
            link: m.link,
            publishedAt: m.publishedAt,
            imageUrls: [...m.imageUrls],
          ),
      ];
    } on BlogImportFailure {
      rethrow;
    } catch (error) {
      throw _failure(error);
    }
  }

  @override
  Future<BlogPhotoImport> importPhotos(
    List<BlogPhotoPick> picks, {
    required bool rightsConfirmed,
  }) async {
    try {
      final m = await _blog.importBlogPhotos(
        api.ImportBlogPhotosDto(
          items: [
            for (final p in picks)
              api.BlogPhotoPickDto(postLink: p.postLink, imageUrl: p.imageUrl),
          ],
          rightsConfirmed: rightsConfirmed,
        ),
      );
      if (m == null) throw const BlogImportFailure(BlogImportFailureKind.other);
      return BlogPhotoImport(
        drafts: [
          for (final d in m.drafts)
            FeaturedPost(
              // 블로그 가져오기는 사진만 돌려준다(서버 규칙). 출처·종류도 서버 값을 그대로 옮긴다.
              source: d.source_ == api.FeaturedPostSource.NAVER_BLOG
                  ? FeaturedPostSource.naverBlog
                  : FeaturedPostSource.gallery,
              kind: d.kind == api.FeaturedPostKind.VIDEO
                  ? FeaturedPostKind.video
                  : FeaturedPostKind.photo,
              photoUrl: d.photoUrl,
              caption: d.caption,
              mediaPath: d.mediaPath,
              thumbnailPath: d.thumbnailPath,
              sourceUrl: d.sourceUrl,
            ),
        ],
        failedCount: m.failed.length,
      );
    } on BlogImportFailure {
      rethrow;
    } catch (error) {
      throw _failure(error);
    }
  }

  static Future<BlogVerification> _call(
    Future<api.BlogVerificationModel?> Function() request,
  ) async {
    try {
      final m = await request();
      if (m == null) throw const BlogImportFailure(BlogImportFailureKind.other);
      return BlogVerification(
        blogId: m.blogId,
        code: m.code,
        verified: m.verified,
      );
    } on BlogImportFailure {
      rethrow;
    } catch (error) {
      throw _failure(error);
    }
  }

  // 서버 문구(`api/src/matching/blog-import/blog-import.service.ts`). 둘 다 409 CONFLICT라 문구로 가른다(인스타 개인 계정과 같은 방식).
  static const _noBlogIdMessage = '먼저 프로필에서 네이버 블로그 아이디를 적어 주세요.';
  static const _blogNotFoundMessage = '블로그를 찾지 못했어요. 아이디를 확인해 주세요.';

  /// 서버 문구는 4xx일 때만 담는다. 5xx 본문은 화면에 보이지 않는다.
  static BlogImportFailure _failure(Object error) {
    final e = ApiError.from(error);
    final status = e.status;
    if (e.isNetwork) {
      return const BlogImportFailure(BlogImportFailureKind.network);
    }
    if (status == null) {
      return const BlogImportFailure(BlogImportFailureKind.other);
    }
    if (status >= 500) {
      return const BlogImportFailure(BlogImportFailureKind.server);
    }
    final message = status >= 400 ? e.message : null;
    final kind = switch (status) {
      409 when message == _noBlogIdMessage => BlogImportFailureKind.noBlogId,
      409 when message == _blogNotFoundMessage =>
        BlogImportFailureKind.blogNotFound,
      429 => BlogImportFailureKind.rateLimited,
      _ => BlogImportFailureKind.other,
    };
    return BlogImportFailure(kind, message: message);
  }
}
