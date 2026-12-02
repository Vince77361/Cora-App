import 'package:flutter/foundation.dart';
import 'package:supabase_flutter/supabase_flutter.dart'
    show AuthException, GoTrueClient, Session, User;

import '../../../core/time/clock.dart';
import '../domain/auth_repository.dart';
import '../domain/auth_session.dart';
import 'sign_in_adapter.dart';
import 'supabase_failures.dart';

/// Supabase Auth의 세션을 다룬다. 앱에서 `supabase_flutter`를 아는 기능 코드는 이
/// `features/auth/data` 안의 파일뿐이다(앱 시작점 main.dart는 SDK 초기화만 한다).
class SupabaseAuthRepository implements AuthRepository {
  SupabaseAuthRepository(
    this._auth, {
    required SignInAdapter signInAdapter,
    this._clock = const SystemClock(),
  }) : _adapter = signInAdapter;

  final GoTrueClient _auth;

  /// 로그인하는 방법. 세션 감시·갱신·로그아웃·보관은 이 클래스가 하고, 로그인 한 번이
  /// 어떻게 이루어지는지만 어댑터가 안다.
  final SignInAdapter _adapter;

  final Clock _clock;

  @override
  AuthSession? get currentSession => _toDomain(_auth.currentSession);

  @override
  Future<String?> validAccessToken() async {
    if (_auth.currentSession?.isExpired ?? false) {
      try {
        // SDK의 만료 판정은 여유 시간(30초)을 두고, 동시에 부른 갱신은 하나로 합쳐 준다.
        await _auth.refreshSession();
      } catch (error) {
        // 리프레시 토큰이 무효하면 SDK가 signedOut을 직접 보내 라우터가 로그인 화면으로
        // 보낸다. 네트워크 오류는 세션이 끝난 것이 아니므로 아래에서 남은 토큰의 실제
        // 만료 시각으로 판정한다. 어느 쪽이든 이 함수는 던지지 않는다.
        _debugLog('요청 전 토큰 갱신 실패', error);
      }
    }
    final session = _auth.currentSession;
    if (session == null) return null;
    // 갱신에 실패한 채 SDK의 여유(30초) 안에 든 토큰은 아직 쓸 수 있다. 실제 `exp`가 지났을
    // 때만 헤더 없이 보낸다. 헤더가 없는 요청의 401은 로그아웃을 일으키지 않아서 사용자는
    // 로그아웃 대신 오류 화면과 "다시 시도"를 본다.
    if (session.isExpired && _pastExp(session)) return null;
    return session.accessToken;
  }

  bool _pastExp(Session session) {
    final exp = session.expiresAt;
    if (exp == null) return false;
    return !_clock.now().isBefore(
      DateTime.fromMillisecondsSinceEpoch(exp * 1000),
    );
  }

  @override
  Stream<AuthSession?> watchSession() {
    return Stream<AuthSession?>.multi((controller) {
      // 첫 값은 지금 세션이다. Supabase.initialize가 저장된 세션을 이미 올려 두었으므로
      // 다시 켠 앱이 로그인 화면을 거치지 않는다.
      controller.add(currentSession);
      // onAuthStateChange는 지난 사건을 처음부터 다시 흘려보낸다(ReplaySubject). 사건에
      // 실린 옛 세션을 그대로 쓰면 지금 세션을 보낸 뒤 옛 값으로 되돌아갈 수 있으므로,
      // 사건은 "바뀌었다"는 신호로만 쓰고 그 순간의 현재 세션을 읽는다.
      final subscription = _auth.onAuthStateChange.listen(
        (_) => controller.add(currentSession),
        // 토큰 갱신의 네트워크 오류도 여기로 온다. 세션이 끝난 것은 아니므로(끝나면 SDK가
        // signedOut을 따로 보낸다) 흘려보내지 않고 디버그 로그만 남긴다.
        onError: (Object error, StackTrace _) => _debugLog('세션 갱신 오류', error),
      );
      controller.onCancel = subscription.cancel;
    }).distinct();
  }

  @override
  Future<void> requestPhoneCode(String phoneDigits) =>
      _guard(() => _adapter.requestPhoneCode(phoneDigits));

  @override
  Future<void> verifyPhoneCode({
    required String phoneDigits,
    required String code,
  }) => _guard(
    () => _adapter.verifyPhoneCode(phoneDigits: phoneDigits, code: code),
  );

  @override
  Future<void> signInWithKakao() => _guard(_adapter.signInWithKakao);

  @override
  Future<void> signInWithNaver() => _guard(_adapter.signInWithNaver);

  @override
  String? get currentPhone {
    final user = _auth.currentUser;
    return user == null ? null : _adapter.phoneOf(user);
  }

  @override
  Future<void> requestPhoneChange(String phoneDigits) =>
      _guard(() => _adapter.requestPhoneChange(_signedInUser(), phoneDigits));

  @override
  Future<void> confirmPhoneChange({
    required String phoneDigits,
    required String code,
  }) => _guard(
    () => _adapter.confirmPhoneChange(
      _signedInUser(),
      phoneDigits: phoneDigits,
      code: code,
    ),
  );

  // 번호 바꾸기는 로그인한 사용자만 한다. 세션이 그 사이 끝났다면 실패로 돌려보낸다.
  User _signedInUser() {
    final user = _auth.currentUser;
    if (user == null) throw const AuthFailure.unknown('not_signed_in');
    return user;
  }

  @override
  Future<void> signOut() async {
    if (_auth.currentSession == null) return;
    try {
      // SDK는 서버에 알리기 전에 기기의 세션부터 지운다. 서버 쪽 무효화가 실패해도(오프라인 등)
      // 기기에서는 이미 로그아웃이므로 호출한 쪽에 던지지 않는다.
      await _auth.signOut();
    } catch (error) {
      _debugLog('로그아웃 서버 요청 실패', error);
    }
  }

  // 어댑터와 SDK가 던지는 모든 오류를 도메인 오류로 바꾼다.
  Future<void> _guard(Future<void> Function() action) async {
    try {
      await action();
    } catch (error, stackTrace) {
      final failure = toAuthFailure(error);
      _debugLog('로그인 실패', failure);
      Error.throwWithStackTrace(failure, stackTrace);
    }
  }

  static AuthSession? _toDomain(Session? session) => session == null
      ? null
      : AuthSession(userId: session.user.id, accessToken: session.accessToken);

  // 오류의 종류(코드)만 남긴다. 메시지에는 이메일 같은 개인정보가 섞일 수 있다.
  static void _debugLog(String what, Object error) {
    if (!kDebugMode) return;
    final code = error is AuthException
        ? (error.code ?? error.statusCode)
        : error is AuthFailure
        ? error.kind.name
        : error.runtimeType;
    debugPrint('[auth] $what: $code');
  }
}
