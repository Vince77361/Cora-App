import 'dart:async';

import 'package:cora/features/consent/domain/consent_repository.dart';

import '../onboarding/fake_me_repository.dart';

/// 보낸 동의 한 건.
class RecordedConsent {
  const RecordedConsent({
    required this.termsVersion,
    required this.privacyVersion,
    required this.ageOver14,
    required this.via,
  });

  final String termsVersion;
  final String privacyVersion;
  final bool ageOver14;
  final ConsentVia via;
}

/// 손으로 쓴 가짜 동의 저장소. 성공하면 [me]의 동의 상태를 거둬서 내 정보를 다시 읽었을 때 동의한 사용자가 된다.
class FakeConsentRepository implements ConsentRepository {
  FakeConsentRepository({this.me});

  final FakeMeRepository? me;

  final recorded = <RecordedConsent>[];

  /// 앞에서부터 하나씩 꺼내 던진다. 비면 성공한다(첫 번째 409, 두 번째 성공 같은 흐름).
  final failures = <Exception>[];

  /// 설정하면 [record]가 이 Completer가 끝날 때까지 기다린다(저장 중 상태).
  Completer<void>? hold;

  int calls = 0;

  @override
  Future<void> record({
    required String termsVersion,
    required String privacyVersion,
    required bool ageOver14,
    required ConsentVia via,
  }) async {
    calls++;
    await hold?.future;
    if (failures.isNotEmpty) throw failures.removeAt(0);
    recorded.add(
      RecordedConsent(
        termsVersion: termsVersion,
        privacyVersion: privacyVersion,
        ageOver14: ageOver14,
        via: via,
      ),
    );
    me?.clearConsent();
  }
}
