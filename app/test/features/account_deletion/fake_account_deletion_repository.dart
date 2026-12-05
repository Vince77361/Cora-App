import 'package:cora/features/account_deletion/domain/account_deletion_repository.dart';

/// 손으로 쓴 가짜 탈퇴 저장소. 기본은 바로 받아들이고, [refuseWith]나 [failNext]로 실패를 만든다.
class FakeAccountDeletionRepository implements AccountDeletionRepository {
  int requests = 0;

  /// 주면 서버가 이 문구로 거절한 것처럼 [AccountDeletionRefused]를 던진다.
  String? refuseWith;

  /// true이면 연결이 끊긴 것처럼 [AccountDeletionFailure]를 던진다.
  bool failNext = false;

  @override
  Future<void> request() async {
    requests += 1;
    if (failNext) throw const AccountDeletionFailure();
    final reason = refuseWith;
    if (reason != null) throw AccountDeletionRefused(reason);
  }
}
