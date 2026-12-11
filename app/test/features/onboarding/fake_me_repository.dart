import 'dart:async';

import 'package:cora/features/onboarding/domain/me.dart';
import 'package:cora/features/onboarding/domain/me_repository.dart';
import 'package:cora/features/onboarding/domain/user_role.dart';

/// 손으로 쓴 가짜 내 정보 저장소. 서버가 가진 역할을 흉내 내고 실패와 지연을 정한다.
class FakeMeRepository implements MeRepository {
  /// [role]이 서버에 저장된 역할이다. null이면 아직 고르지 않은 사람.
  FakeMeRepository({
    this.role,
    this.consentRequired = false,
    this.consentReason,
    this.ageConfirmationRequired = false,
  });

  /// 서버에 저장된 역할. [updateRole]이 바꾼다.
  UserRole? role;

  /// 동의 상태(서버 `/me`의 `consentRequired`·`consentReason`·`ageConfirmationRequired`). 기본은 동의를 마친 사용자다.
  bool consentRequired;
  ConsentReason? consentReason;
  bool ageConfirmationRequired;

  /// 동의를 기록한 뒤의 서버를 흉내 낸다(다시 읽으면 동의가 필요 없다).
  void clearConsent() {
    consentRequired = false;
    consentReason = null;
    ageConfirmationRequired = false;
  }

  /// true이면 [fetchMe]가 [MeFailure]를 던진다(서버에 닿지 않는 상황).
  bool failFetch = false;

  /// true이면 [updateRole]이 [MeFailure]를 던진다.
  bool failSave = false;

  /// 설정하면 [fetchMe]가 이 Completer가 끝날 때까지 기다린다(불러오는 중 상태 확인용).
  Completer<void>? holdFetch;

  /// 설정하면 [updateRole]이 이 Completer가 끝날 때까지 기다린다(저장 중 상태 확인용).
  Completer<void>? holdSave;

  /// 설정하면 [fetchMe]가 읽기 전에 이 함수를 부른다(같은 요청이 403으로 응답돼 앱이 정지 표시를 켜는 일을 흉내 낸다).
  void Function()? onFetch;

  /// 서버가 돌려주는 내 ID. 다른 계정으로 바뀐 상황을 흉내 낼 때 바꾼다.
  String userId = 'user-1';

  int fetchCalls = 0;
  int updateCalls = 0;

  /// 마지막으로 저장에 성공한 역할.
  UserRole? savedRole;

  @override
  Future<Me> fetchMe() async {
    fetchCalls++;
    // 요청을 보낸 시점의 계정으로 답한다(느린 응답이 돌아올 때 계정이 바뀌었어도 옛 계정의 값이다).
    final id = userId;
    onFetch?.call();
    final hold = holdFetch;
    if (hold != null) await hold.future;
    if (failFetch) throw const MeFailure();
    return Me(
      id: id,
      role: role,
      consentRequired: consentRequired,
      consentReason: consentReason,
      ageConfirmationRequired: ageConfirmationRequired,
    );
  }

  @override
  Future<Me> updateRole(UserRole next) async {
    updateCalls++;
    final hold = holdSave;
    if (hold != null) await hold.future;
    if (failSave) throw const MeFailure();
    role = next;
    savedRole = next;
    return Me(
      id: 'user-1',
      role: next,
      consentRequired: consentRequired,
      consentReason: consentReason,
      ageConfirmationRequired: ageConfirmationRequired,
    );
  }
}
