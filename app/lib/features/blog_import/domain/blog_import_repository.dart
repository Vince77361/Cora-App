import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'blog_photo_import.dart';
import 'blog_post_candidate.dart';
import 'blog_verification.dart';

/// 네이버 블로그 본인 확인과 사진 가져오기를 서버와 주고받는 포트.
abstract class BlogImportRepository {
  /// 확인 코드를 받는다. 이미 받았으면 같은 코드이고, 확인됐는지도 함께 온다(여러 번 불러도 같다). RSS는 읽지 않는다.
  Future<BlogVerification> startVerification();

  /// 서버가 RSS를 한 번 읽어 소개글에서 코드를 찾는다. 못 찾으면 실패가 아니라 `verified: false`다.
  Future<BlogVerification> checkVerification();

  /// 확인된 블로그의 최근 글(최대 20개)과 글마다 사진 후보. 서버는 아무것도 저장하지 않는다. 확인 전이면 403.
  Future<List<BlogPostCandidate>> listPosts();

  /// 고른 사진만 서버가 우리 저장소로 복사해 초안으로 돌려준다(저장은 대표 게시물 화면의 `저장하기`).
  /// [rightsConfirmed]는 `내가 찍었거나 써도 되는 사진이에요` 체크이고, 서버는 true만 받는다.
  Future<BlogPhotoImport> importPhotos(
    List<BlogPhotoPick> picks, {
    required bool rightsConfirmed,
  });
}

/// 실패의 갈래. 화면이 문구와 다음 행동을 가른다.
enum BlogImportFailureKind {
  /// 프로필에 블로그 아이디가 없다(409). 프로필 고치기로 보낸다.
  noBlogId,

  /// 그 아이디의 블로그가 없다(409, RSS 404).
  blogNotFound,

  /// 너무 자주 불렀다(429).
  rateLimited,

  /// 서버 오류(5xx). 확인하기에서는 네이버 연결 실패다(서버가 네이버 쪽 실패를 500으로 보낸다).
  server,

  /// 서버에 닿지 못했다(끊김, 시간 초과).
  network,

  /// 그 밖의 거절(4xx).
  other,
}

/// 서버에 닿지 못했거나 서버가 거절했다. [message]는 서버가 화면에 그대로 보이라고 보낸 문구(4xx일 때만)다.
class BlogImportFailure implements Exception {
  const BlogImportFailure(this.kind, {this.message});

  final BlogImportFailureKind kind;
  final String? message;

  // 문구에 블로그 아이디가 섞일 수 있어 로그에는 갈래만 남긴다.
  @override
  String toString() => 'BlogImportFailure(${kind.name})';
}

/// 기본값은 일부러 던진다. main.dart가 API 구현으로, 테스트가 가짜로 바꿔 끼운다.
final blogImportRepositoryProvider = Provider<BlogImportRepository>(
  (ref) => throw UnimplementedError(
    'blogImportRepositoryProvider must be overridden',
  ),
);
