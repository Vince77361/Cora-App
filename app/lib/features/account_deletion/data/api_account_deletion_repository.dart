import 'package:cora_api/api.dart' as api;

import '../../../core/network/api_error.dart';
import '../domain/account_deletion_repository.dart';

/// 생성된 API 클라이언트(`cora_api`)로 탈퇴를 요청한다. 생성된 타입은 이 파일 밖으로 내보내지 않는다.
class ApiAccountDeletionRepository implements AccountDeletionRepository {
  ApiAccountDeletionRepository(api.ApiClient client)
    : _api = api.AccountDeletionApi(client);

  final api.AccountDeletionApi _api;

  @override
  Future<void> request() async {
    try {
      await _api.deleteMe();
    } catch (error) {
      final e = ApiError.from(error);
      // 막는 사유가 있으면 서버가 사용자에게 보여 줄 문구를 보낸다(409). 그 문구를 그대로 쓴다.
      final message = e.message;
      if (e.isConflict && message != null && message.isNotEmpty) {
        throw AccountDeletionRefused(message);
      }
      throw const AccountDeletionFailure();
    }
  }
}
