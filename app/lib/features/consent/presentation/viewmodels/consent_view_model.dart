import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../auth/domain/current_user_provider.dart';
import '../../../onboarding/presentation/viewmodels/me_view_model.dart';
import '../../../server_config/presentation/viewmodels/server_config_view_model.dart';
import '../../domain/consent_repository.dart';

/// 동의를 기록하는 중인지, 실패했는지를 담는다. 값은 쓰지 않고(`void`) 로딩·오류 상태만 본다.
///
/// 기록에 성공하면 내 정보를 다시 읽는다. 서버가 `consentRequired`를 거두었으므로 라우터가 동의 화면 밖
/// (역할 선택이나 홈)으로 보낸다.
///
/// Riverpod의 자동 재시도는 끈다. 실패하면 화면의 `다시 시도`가 [submit]을 다시 부른다.
final consentViewModelProvider = AsyncNotifierProvider<ConsentViewModel, void>(
  ConsentViewModel.new,
  retry: (_, _) => null,
);

class ConsentViewModel extends AsyncNotifier<void> {
  /// 기록에 성공한 횟수. 화면 없이 기록한 직후에도 서버가 여전히 동의를 요구하면(서버끼리 버전이 어긋난 경우)
  /// 같은 기록을 끝없이 되풀이하지 않도록 화면이 이 값을 본다.
  int successCount = 0;

  /// 기록하는 중인가. 처음 [build]가 끝나기 전의 로딩 상태와 구분하려고 따로 둔다.
  bool _busy = false;

  @override
  FutureOr<void> build() {
    // 로그인한 사용자가 바뀌면(로그아웃·다른 계정) 지난 사용자의 기록 횟수와 오류를 버린다.
    ref.watch(currentUserIdProvider);
    successCount = 0;
  }

  /// 현재 버전의 약관·방침(과 [ageOver14]가 true이면 만 14세 확인)을 [via] 경로로 기록한다. 성공하면 true.
  Future<bool> submit({
    required ConsentVia via,
    required bool ageOver14,
  }) async {
    // 이미 기록하는 중이면 한 번 더 보내지 않는다(버튼 연타).
    if (_busy) return false;
    _busy = true;
    state = const AsyncLoading();
    try {
      state = await AsyncValue.guard(() => _record(via, ageOver14));
    } finally {
      _busy = false;
    }
    if (state.hasError) return false;
    successCount++;
    // 서버가 동의를 받았으니 내 정보를 새로 읽어 라우터가 다음 화면을 고르게 한다.
    ref.invalidate(meViewModelProvider);
    return true;
  }

  /// 서버가 현재 버전과 다르다고(409) 하면 설정을 다시 읽어 한 번만 다시 보낸다. 두 번째도 거절되면 실패다.
  Future<void> _record(ConsentVia via, bool ageOver14) async {
    final repository = ref.read(consentRepositoryProvider);
    Future<void> send() async {
      // 지난번 설정 읽기가 실패한 채로 남아 있으면 다시 시도가 같은 오류만 되풀이하므로 먼저 비운다.
      if (ref.read(serverConfigViewModelProvider).hasError) {
        ref.invalidate(serverConfigViewModelProvider);
      }
      final config = await ref.read(serverConfigViewModelProvider.future);
      await repository.record(
        termsVersion: config.termsVersion,
        privacyVersion: config.privacyVersion,
        ageOver14: ageOver14,
        via: via,
      );
    }

    try {
      await send();
    } on ConsentVersionMismatch {
      ref.invalidate(serverConfigViewModelProvider);
      await send();
    }
  }
}
