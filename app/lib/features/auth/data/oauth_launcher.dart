import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:supabase_flutter/supabase_flutter.dart'
    show GoTrueClient, GoTrueClientSignInProvider, LaunchMode, OAuthProvider;

import '../domain/auth_repository.dart';

/// 소셜 로그인 창을 여는 일만 맡는다. 결과(세션)는 이 함수가 돌려주지 않고 Supabase가 딥링크로 받아
/// `onAuthStateChange`로 알린다. 그래서 돌아온 값은 "창이 열렸다"는 것뿐이고, 열지 못했으면 던진다.
///
/// 어댑터가 주입받아 쓰므로 테스트는 브라우저를 띄우지 않는 가짜를 끼운다.
abstract class OAuthLauncher {
  Future<void> launch(OAuthProvider provider, {required String redirectTo});
}

/// 실제 실행기. supabase_flutter의 `signInWithOAuth`가 PKCE 검증값을 만들어 보안 저장소에 두고
/// 제공자 주소를 연다.
///
/// 외부 브라우저(`externalApplication`)로 연다. 앱 안의 브라우저 창(SFSafariViewController·Custom Tabs)은
/// 커스텀 스킴(`cora://`) 복귀 뒤에도 창이 앱 위에 남고, 사용자가 창을 닫아도 앱이 알 방법이 없다.
/// 외부 브라우저는 앱이 백그라운드로 가고 돌아올 때 생명주기 사건이 나와서 취소를 알아챌 수 있다
/// ([AppLifecycleSignal]). 카카오톡이 깔려 있으면 카카오 계정 화면이 카카오톡으로 넘기는 것도 외부
/// 브라우저에서 자연스럽다.
class SupabaseOAuthLauncher implements OAuthLauncher {
  const SupabaseOAuthLauncher(this._auth);

  final GoTrueClient _auth;

  @override
  Future<void> launch(
    OAuthProvider provider, {
    required String redirectTo,
  }) async {
    final opened = await _auth.signInWithOAuth(
      provider,
      redirectTo: redirectTo,
      authScreenLaunchMode: LaunchMode.externalApplication,
    );
    // false는 브라우저를 열지 못했다는 뜻이다(열 앱이 없거나 기기가 막았다).
    if (!opened) throw const AuthFailure.unknown('oauth_not_launched');
  }
}

/// 한 번 울리는 타이머를 만든다. 테스트는 시간이 흐르지 않는 가짜를 끼운다.
typedef OneShotTimer =
    Timer Function(Duration duration, void Function() callback);

/// 앱이 앞으로 나오고 뒤로 가는 것을 알리는 신호. 사용자가 로그인 창을 닫고 돌아오는 것(취소)은
/// SDK가 알려 주지 않아서 이것으로 짐작한다.
abstract class AppLifecycleSignal {
  Stream<AppLifecycleState> get changes;
}

/// 실제 신호. 구독할 때 `AppLifecycleListener`를 만들어서 앱을 띄운 뒤에만 바인딩을 건드린다.
class WidgetsLifecycleSignal implements AppLifecycleSignal {
  const WidgetsLifecycleSignal();

  @override
  Stream<AppLifecycleState> get changes => Stream.multi((controller) {
    final listener = AppLifecycleListener(onStateChange: controller.add);
    controller.onCancel = listener.dispose;
  });
}
