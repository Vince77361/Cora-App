import 'package:cora/features/blog_import/domain/blog_import_repository.dart';
import 'package:cora/features/blog_import/domain/blog_photo_import.dart';
import 'package:cora/features/blog_import/domain/blog_post_candidate.dart';
import 'package:cora/features/blog_import/domain/blog_verification.dart';
import 'package:cora/features/featured_posts/domain/featured_post.dart';

/// 손으로 쓴 가짜 블로그 가져오기 저장소. 서버의 본인 확인 상태(아이디·코드·확인 여부)와 글 후보·가져오기를 흉내 낸다.
class FakeBlogImportRepository implements BlogImportRepository {
  FakeBlogImportRepository({
    this.blogId = 'min_daily',
    this.code = 'CORA-AB12CD',
    this.verified = false,
    List<BlogPostCandidate>? posts,
  }) : posts = posts ?? samplePosts();

  String blogId;
  String code;
  bool verified;

  /// [listPosts]가 돌려줄 글 후보.
  List<BlogPostCandidate> posts;

  /// 설정하면 [startVerification]이 이 실패를 던진다(아이디 없음 등).
  BlogImportFailure? startFailure;

  /// 설정하면 [checkVerification]이 이 실패를 던진다(네이버 오류 등).
  BlogImportFailure? checkFailure;

  /// 설정하면 [listPosts]가 이 실패를 던진다(429 등).
  BlogImportFailure? listFailure;

  /// 설정하면 [importPhotos]가 이 실패를 던진다.
  BlogImportFailure? importFailure;

  /// 이 사진 주소들은 서버가 받지 못한 것처럼 failed로 돌린다.
  Set<String> failingImageUrls = {};

  /// true이면 [checkVerification]이 소개글에서 코드를 찾은 것처럼 확인된다.
  bool foundOnCheck = false;

  int startCalls = 0;
  int checkCalls = 0;
  int listCalls = 0;

  /// [importPhotos]에 넘어온 고른 사진들(부른 차례대로).
  final imported = <List<BlogPhotoPick>>[];

  /// [importPhotos]에 넘어온 권리 체크 값들.
  final rights = <bool>[];

  @override
  Future<BlogVerification> startVerification() async {
    startCalls++;
    final failure = startFailure;
    if (failure != null) throw failure;
    return BlogVerification(blogId: blogId, code: code, verified: verified);
  }

  @override
  Future<BlogVerification> checkVerification() async {
    checkCalls++;
    final failure = checkFailure;
    if (failure != null) throw failure;
    if (foundOnCheck) verified = true;
    return BlogVerification(blogId: blogId, code: code, verified: verified);
  }

  @override
  Future<List<BlogPostCandidate>> listPosts() async {
    listCalls++;
    final failure = listFailure;
    if (failure != null) throw failure;
    return [...posts];
  }

  @override
  Future<BlogPhotoImport> importPhotos(
    List<BlogPhotoPick> picks, {
    required bool rightsConfirmed,
  }) async {
    imported.add([...picks]);
    rights.add(rightsConfirmed);
    final failure = importFailure;
    if (failure != null) throw failure;
    final drafts = <FeaturedPost>[];
    var failed = 0;
    for (final pick in picks) {
      if (failingImageUrls.contains(pick.imageUrl)) {
        failed++;
        continue;
      }
      final title = posts
          .firstWhere((p) => p.link == pick.postLink)
          .title
          .trim();
      drafts.add(
        FeaturedPost(
          source: FeaturedPostSource.naverBlog,
          kind: FeaturedPostKind.photo,
          photoUrl: 'https://photos.test/featured-posts/${drafts.length}.png',
          caption: title,
          mediaPath: 'featured-posts/user-1/${drafts.length}.png',
          sourceUrl: pick.postLink,
        ),
      );
    }
    return BlogPhotoImport(drafts: drafts, failedCount: failed);
  }
}

/// 네이버 블로그 사진 주소(허용 호스트).
String blogPhoto(String post, int k) =>
    'https://postfiles.pstatic.net/$post/photo-$k.jpg';

/// 블로그 글 후보 하나. [photos]장의 허용 호스트 사진이 붙는다.
BlogPostCandidate blogPost(
  String no, {
  String? title,
  int photos = 2,
  List<String>? imageUrls,
  DateTime? publishedAt,
}) => BlogPostCandidate(
  title: title ?? '견본 글 $no',
  link: 'https://blog.naver.com/min_daily/$no',
  publishedAt: publishedAt ?? DateTime.utc(2026, 11, 20, 1),
  imageUrls: imageUrls ?? [for (var k = 1; k <= photos; k++) blogPhoto(no, k)],
);

/// 서버 가짜 어댑터와 같은 꼴: 사진 0·2·4장 글 셋.
List<BlogPostCandidate> samplePosts() => [
  blogPost('101', title: '견본 글 하나', photos: 0),
  blogPost(
    '102',
    title: '견본 글 둘',
    photos: 2,
    publishedAt: DateTime.utc(2026, 11, 18, 1),
  ),
  blogPost(
    '103',
    title: '견본 글 셋',
    photos: 4,
    publishedAt: DateTime.utc(2026, 11, 15, 1),
  ),
];
