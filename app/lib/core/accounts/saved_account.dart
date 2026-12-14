import 'package:flutter/foundation.dart' show immutable;

import '../../features/onboarding/domain/user_role.dart';

/// 이 기기에 저장된 계정 하나를 화면에 보여 주는 모양. 세션(토큰)은 일부러 담지 않는다:
/// 화면과 ViewModel이 토큰을 만질 길이 없어야 로그나 오류 문구로 새지 않는다.
@immutable
class SavedAccount {
  const SavedAccount({
    required this.userId,
    required this.maskedPhone,
    required this.role,
    required this.lastUsedAt,
  });

  /// Supabase Auth의 사용자 ID. 같은 계정인지는 이 값으로만 판단한다.
  final String userId;

  /// 가린 휴대폰 번호(`010-****-9100`). 번호로 로그인하지 않은 계정이면 null.
  /// 이 모양에는 가린 번호만 둔다(목록에서 알아보는 데는 뒤 네 자리면 된다). 키체인에 든 세션 JSON의 `user`에는
  /// 전체 번호가 들어 있지만(SDK가 쓰는 것과 같은 값), 화면과 ViewModel은 세션을 만지지 않는다.
  final String? maskedPhone;

  /// 마지막으로 본 역할. 아직 고르지 않았거나 모르면 null.
  final UserRole? role;

  /// 마지막으로 쓴 시각. 5개가 넘칠 때 가장 오래 안 쓴 계정을 지우는 기준이다.
  final DateTime lastUsedAt;

  @override
  bool operator ==(Object other) =>
      other is SavedAccount &&
      other.userId == userId &&
      other.maskedPhone == maskedPhone &&
      other.role == role &&
      other.lastUsedAt == lastUsedAt;

  @override
  int get hashCode => Object.hash(userId, maskedPhone, role, lastUsedAt);

  @override
  String toString() => 'SavedAccount(userId: $userId)';
}
