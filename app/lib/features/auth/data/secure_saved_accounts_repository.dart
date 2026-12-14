import 'dart:convert';

import 'package:flutter/foundation.dart';

import '../../../core/accounts/saved_accounts_repository.dart';
import '../../onboarding/domain/user_role.dart';
import 'secure_key_value_store.dart';

/// 저장된 계정 목록(세션 포함)을 보안 저장소(Keychain/Keystore)의 한 항목에 두는 구현.
///
/// 세션에는 액세스·리프레시 토큰이 들어 있으므로 SharedPreferences처럼 평문 설정 파일에 두지 않는다.
/// 한 항목에 목록 전체를 JSON으로 두어 "5개 이하, 중복 없음"을 한 번의 쓰기로 지킨다.
/// 값은 로그와 오류 문구에 남기지 않는다(오류는 종류만 본다).
class SecureSavedAccountsRepository extends StoredAccountsRepository {
  SecureSavedAccountsRepository(this._store);

  final SecureKeyValueStore _store;

  /// 보안 저장소의 키. 앱을 지웠다 다시 깔면 첫 실행 정리가 이 키도 지운다([firstRunClearedKeys]).
  /// 형식을 바꾸면 접미사의 버전을 올리고, 옛 키도 정리 대상에 남긴다.
  static const storageKey = 'cora.savedAccounts.v1';

  @override
  Future<List<StoredAccount>> readAll() async {
    // 저장소를 읽지 못하면 던진다(부모가 목록 읽기는 빈 목록으로, 저장은 실패로 다룬다).
    final raw = await _store.read(storageKey);
    if (raw == null) {
      return [];
    }
    try {
      final decoded = jsonDecode(raw);
      final list = (decoded as Map<String, dynamic>)['accounts'] as List;
      return [for (final item in list) _fromJson(item as Map<String, dynamic>)];
    } catch (error) {
      // 내용이 깨졌으면 없는 것으로 본다(다음 저장이 새로 쓴다).
      if (kDebugMode) {
        debugPrint('[accounts] 저장된 계정 해석 실패: ${error.runtimeType}');
      }
      return [];
    }
  }

  @override
  Future<void> writeAll(List<StoredAccount> accounts) {
    if (accounts.isEmpty) return _store.delete(storageKey);
    return _store.write(
      storageKey,
      jsonEncode({
        'accounts': [for (final a in accounts) _toJson(a)],
      }),
    );
  }

  @override
  Future<void> deleteAll() => _store.delete(storageKey);

  static Map<String, Object?> _toJson(StoredAccount a) => {
    'userId': a.userId,
    'session': a.session,
    'lastUsedAt': a.lastUsedAt.toUtc().toIso8601String(),
    'maskedPhone': a.maskedPhone,
    'role': a.role?.name,
  };

  static StoredAccount _fromJson(Map<String, dynamic> json) => StoredAccount(
    userId: json['userId'] as String,
    session: json['session'] as String,
    lastUsedAt: DateTime.parse(json['lastUsedAt'] as String),
    maskedPhone: json['maskedPhone'] as String?,
    role: switch (json['role']) {
      'store' => UserRole.store,
      'creator' => UserRole.creator,
      _ => null,
    },
  );
}
