import 'package:cora/features/blog_import/domain/blog_import_repository.dart';
import 'package:cora/features/blog_import/domain/blog_verification.dart';

/// 손으로 쓴 가짜 블로그 가져오기 저장소. 서버의 본인 확인 상태(아이디·코드·확인 여부)를 흉내 낸다.
class FakeBlogImportRepository implements BlogImportRepository {
  FakeBlogImportRepository({
    this.blogId = 'min_daily',
    this.code = 'CORA-AB12CD',
    this.verified = false,
  });

  String blogId;
  String code;
  bool verified;

  /// 설정하면 [startVerification]이 이 실패를 던진다(아이디 없음 등).
  BlogImportFailure? startFailure;

  /// 설정하면 [checkVerification]이 이 실패를 던진다(네이버 오류 등).
  BlogImportFailure? checkFailure;

  /// true이면 [checkVerification]이 소개글에서 코드를 찾은 것처럼 확인된다.
  bool foundOnCheck = false;

  int startCalls = 0;
  int checkCalls = 0;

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
}
