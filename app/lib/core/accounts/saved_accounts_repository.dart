import 'package:flutter/foundation.dart' show immutable;

import '../../features/onboarding/domain/user_role.dart';
import 'saved_account.dart';

/// 저장할 수 있는 계정의 최대 개수. 넘치면 가장 오래 안 쓴 계정부터 지운다.
const savedAccountsLimit = 5;

/// 이 기기에서 로그인했던 계정의 목록과 각 계정의 세션을 보관하는 포트.
///
/// 실제 구현은 보안 저장소(Keychain/Keystore)에 두고(`features/auth/data`), 테스트는 메모리 구현을 쓴다.
/// 세션은 토큰이 들어 있는 문자열이라 [sessionOf]로만 꺼낸다. 목록([list])에는 담기지 않는다.
abstract class SavedAccountsRepository {
  /// 저장된 계정. 읽지 못하면 빈 목록이다(저장소가 잠겨 있어도 화면이 죽지 않게).
  Future<List<SavedAccount>> list();

  /// [userId] 계정의 세션 문자열. 없거나 읽지 못하면 null.
  Future<String?> sessionOf(String userId);

  /// [userId] 계정을 저장하거나 갱신한다(같은 계정은 중복 없이 한 줄이다).
  ///
  /// [maskedPhone]·[role]이 null이면 이미 저장된 값을 그대로 둔다. 로그인 직후에는 내 정보를 아직 못 읽어
  /// 역할을 모르는데, 그때 이미 알던 역할을 지우지 않으려는 것이다. 5개를 넘으면 가장 오래 안 쓴 계정을
  /// 지운다(방금 저장한 계정은 지우지 않는다).
  Future<void> upsert({
    required String userId,
    required String session,
    required DateTime now,
    String? maskedPhone,
    UserRole? role,
  });

  /// [userId] 계정만 지운다. 없으면 아무 일도 없다.
  Future<void> remove(String userId);

  /// 모든 계정을 지운다.
  Future<void> clear();
}

/// 저장소 안에서 세션까지 함께 들고 있는 한 줄. 화면 쪽으로는 [toSummary]만 나간다.
@immutable
class StoredAccount {
  const StoredAccount({
    required this.userId,
    required this.session,
    required this.lastUsedAt,
    this.maskedPhone,
    this.role,
  });

  final String userId;

  /// 토큰이 든 세션 문자열.
  final String session;
  final DateTime lastUsedAt;
  final String? maskedPhone;
  final UserRole? role;

  SavedAccount toSummary() => SavedAccount(
    userId: userId,
    maskedPhone: maskedPhone,
    role: role,
    lastUsedAt: lastUsedAt,
  );

  // 로그나 오류 문구에 세션이 새지 않게 사용자 ID만 보여 준다.
  @override
  String toString() => 'StoredAccount(userId: $userId)';
}

/// 목록을 통째로 읽고 쓰는 저장소 위에 규칙(중복 없음, 최대 5개, 오래된 것부터 지우기)을 얹은 공통 몸통.
/// 읽고-고치고-쓰는 일이 겹쳐 서로의 변경을 덮어쓰지 않게 한 번에 하나씩만 돈다.
abstract class StoredAccountsRepository implements SavedAccountsRepository {
  /// 저장된 줄을 모두 읽는다. 저장소를 읽지 못하면 **던진다**: 읽지 못한 채 빈 목록으로 덮어쓰면
  /// 멀쩡한 다른 계정까지 사라지기 때문이다. 내용이 깨졌으면 빈 목록이다.
  Future<List<StoredAccount>> readAll();

  Future<void> writeAll(List<StoredAccount> accounts);

  Future<void> deleteAll();

  Future<void> _tail = Future<void>.value();

  Future<T> _serial<T>(Future<T> Function() action) {
    final run = _tail.then((_) => action());
    _tail = run.then<void>((_) {}, onError: (Object _) {});
    return run;
  }

  @override
  Future<List<SavedAccount>> list() => _serial(() async {
    try {
      return [for (final a in await readAll()) a.toSummary()];
    } catch (_) {
      return const <SavedAccount>[];
    }
  });

  @override
  Future<String?> sessionOf(String userId) => _serial(() async {
    try {
      for (final a in await readAll()) {
        if (a.userId == userId) return a.session;
      }
    } catch (_) {
      // 읽지 못하면 없는 것으로 본다. 호출한 쪽이 "다시 로그인"으로 안내한다.
    }
    return null;
  });

  @override
  Future<void> upsert({
    required String userId,
    required String session,
    required DateTime now,
    String? maskedPhone,
    UserRole? role,
  }) => _serial(() async {
    final all = await readAll();
    final index = all.indexWhere((a) => a.userId == userId);
    final old = index >= 0 ? all[index] : null;
    final next = StoredAccount(
      userId: userId,
      session: session,
      lastUsedAt: now,
      maskedPhone: maskedPhone ?? old?.maskedPhone,
      role: role ?? old?.role,
    );
    if (index >= 0) {
      all[index] = next;
    } else {
      all.add(next);
    }
    while (all.length > savedAccountsLimit) {
      // 방금 저장한 계정은 남기고, 나머지 중 가장 오래 안 쓴 것을 지운다.
      StoredAccount? oldest;
      for (final a in all) {
        if (a.userId == userId) continue;
        if (oldest == null || a.lastUsedAt.isBefore(oldest.lastUsedAt)) {
          oldest = a;
        }
      }
      if (oldest == null) break;
      all.remove(oldest);
    }
    await writeAll(all);
  });

  @override
  Future<void> remove(String userId) => _serial(() async {
    final all = await readAll();
    final kept = all.where((a) => a.userId != userId).toList();
    if (kept.length == all.length) return;
    await writeAll(kept);
  });

  @override
  Future<void> clear() => _serial(deleteAll);
}

/// 메모리에만 두는 구현. 테스트와, 보안 저장소를 끼우지 않은 기본값이다(main.dart가 실제 구현으로 바꾼다).
class InMemorySavedAccountsRepository extends StoredAccountsRepository {
  List<StoredAccount> _accounts = const [];

  @override
  Future<List<StoredAccount>> readAll() async => [..._accounts];

  @override
  Future<void> writeAll(List<StoredAccount> accounts) async =>
      _accounts = [...accounts];

  @override
  Future<void> deleteAll() async => _accounts = const [];
}
