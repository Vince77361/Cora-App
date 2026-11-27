import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:supabase_flutter/supabase_flutter.dart' show GoTrueClient;

import '../../auth/data/fake_sign_in_adapter.dart';
import '../../store_onboarding/domain/naver_place.dart';

/// 시연 앱의 "네이버에서 내 가게 찾기"가 보여 줄 후보 하나. 실제 앱의 [NaverPlace]를 그대로 쓴다:
/// 지점 꼬리를 떼는 `baseName`까지 실제 화면과 같게 보이려는 것이다.
typedef DemoNaverPlace = NaverPlace;

/// 시연 앱이 네이버에서 가게를 찾는 길(포트). 서버가 있으면 실제 검색, 없으면 고정 후보다.
abstract interface class DemoNaverSearch {
  /// [name]과 동네 [area]로 찾은 후보(최대 5곳). 못 찾으면 빈 목록이다.
  /// 실패하면 [DemoNaverSearchException]을 던진다.
  Future<List<DemoNaverPlace>> search(String name, String? area);
}

/// 찾기가 막힌 이유. 화면은 모두 실제 앱의 문구로 바꿔 보이고 원래 오류는 보이지 않는다.
enum DemoNaverSearchProblem {
  /// 서버나 네이버에 닿지 못했다(연결 실패, 10초 넘김, 5xx, 읽을 수 없는 응답, 시연 계정 로그인 실패).
  unreachable,

  /// 요청이 너무 많다(429: 사용자당 분당 10회).
  rateLimited,

  /// 서버가 토큰이나 계정을 받지 않았다(401·403).
  rejected,
}

class DemoNaverSearchException implements Exception {
  const DemoNaverSearchException(this.problem);

  final DemoNaverSearchProblem problem;

  // 서버 응답이나 계정 값이 로그에 남지 않게 분류만 적는다.
  @override
  String toString() => 'DemoNaverSearchException(${problem.name})';
}

/// 지금 시연 앱이 쓰는 검색. 처음에는 서버 없이 도는 [FakeDemoNaverSearch]이고, `main_demo.dart`가 Supabase를
/// 띄운 뒤에만 [LiveDemoNaverSearch]로 바꾼다. 그래서 테스트와 정의값 없는 실행은 언제나 가짜를 쓴다.
/// 테스트는 이 값을 직접 바꿔 끼우고 [resetDemoNaverSearch]로 되돌린다.
DemoNaverSearch demoNaverSearch = const FakeDemoNaverSearch();

/// [demoNaverSearch]를 처음(가짜)으로 되돌린다.
void resetDemoNaverSearch() => demoNaverSearch = const FakeDemoNaverSearch();

/// N1에서 고르고 "이 가게로 페이지 만들기"를 누른 후보. A3가 열릴 때 한 번 읽고 바로 null로 되돌린다
/// (`demoStoreViewPick`과 같은 방식): 다른 길로 연 A3는 캔버스의 한그릇 라멘 그대로다.
final ValueNotifier<DemoNaverPlace?> demoStorePagePick =
    ValueNotifier<DemoNaverPlace?>(null);

/// [demoStorePagePick]을 비운다. 역할을 고르거나 로그아웃할 때, 그리고 시연 테스트마다 부른다. 찾기 길
/// ([resetDemoNaverSearch])과 따로 둔 것은 역할을 고를 때 실제 검색으로 바꿔 끼운 길까지 가짜로 돌리지 않으려는 것이다.
void resetDemoStorePagePick() => demoStorePagePick.value = null;

/// 실제 검색이 로그인할 시연 계정.
sealed class DemoAccount {
  const DemoAccount();
}

/// 소유자 계정(tester1). `config/demo.json`의 `DEMO_EMAIL`·`DEMO_PASSWORD`로 받는다. 값은 코드·로그에 남기지 않는다.
class DemoEmailAccount extends DemoAccount {
  const DemoEmailAccount(this.email, this.password);

  final String email;
  final String password;

  // 계정 값이 오류 메시지나 로그에 찍히지 않게 한다.
  @override
  String toString() => 'DemoEmailAccount(***)';
}

/// seed:dev의 가게 계정(010-0000-0001). 실제 앱 가짜 로그인([FakeSignInAdapter])과 같은 이메일·비밀번호로 들어간다.
class DemoSeedStoreAccount extends DemoAccount {
  const DemoSeedStoreAccount([this.phoneDigits = '01000000001']);

  final String phoneDigits;
}

/// 실제 검색에 필요한 빌드 정의값. 값은 `--dart-define-from-file`·`--dart-define`으로만 받고 코드·로그에 남기지 않는다.
abstract final class DemoLiveConfig {
  static const supabaseUrl = String.fromEnvironment('SUPABASE_URL');
  static const supabaseAnonKey = String.fromEnvironment('SUPABASE_ANON_KEY');
  static const apiBaseUrl = String.fromEnvironment('API_BASE_URL');
  static const email = String.fromEnvironment('DEMO_EMAIL');
  static const password = String.fromEnvironment('DEMO_PASSWORD');
  static const liveFlag = String.fromEnvironment('DEMO_LIVE_NAVER');

  /// 지금 빌드의 정의값으로 고른 계정. null이면 실제 검색을 켜지 않는다.
  static DemoAccount? get account => accountFor(
    supabaseUrl: supabaseUrl,
    supabaseAnonKey: supabaseAnonKey,
    apiBaseUrl: apiBaseUrl,
    email: email,
    password: password,
    liveFlag: liveFlag,
  );

  /// 실제 검색을 켤 수 있는가. 아니면 Supabase를 건드리지 않고 가짜로 돈다
  /// (`flutter run -t lib/main_demo.dart`만으로도, 서버가 없어도 시연이 되게).
  static bool get enabled => account != null;

  /// 계정 고르기(정의값을 인자로 받아 시험할 수 있게 뗐다).
  /// - Supabase 주소·키와 API 주소가 하나라도 비면 null(가짜).
  /// - 소유자 계정(`DEMO_EMAIL`·`DEMO_PASSWORD`)이 있으면 그것이 먼저다(소유자가 정했다).
  /// - 없으면 `DEMO_LIVE_NAVER=on`일 때만 seed:dev 가게 계정 010-0000-0001로 들어간다.
  static DemoAccount? accountFor({
    required String supabaseUrl,
    required String supabaseAnonKey,
    required String apiBaseUrl,
    required String email,
    required String password,
    required String liveFlag,
  }) {
    if (supabaseUrl.isEmpty || supabaseAnonKey.isEmpty || apiBaseUrl.isEmpty) {
      return null;
    }
    if (email.isNotEmpty && password.isNotEmpty) {
      return DemoEmailAccount(email, password);
    }
    if (liveFlag == 'on') return const DemoSeedStoreAccount();
    return null;
  }
}

/// 서버 없이 보이는 고정 후보. F7 직접 입력의 지점(성수점·성수동2가, 합정점·합정동)과 같은 가게다.
class FakeDemoNaverSearch implements DemoNaverSearch {
  const FakeDemoNaverSearch();

  static const places = <DemoNaverPlace>[
    NaverPlace(
      placeKey: 'demo-hangeureut-seongsu',
      name: '한그릇 라멘 성수점',
      category: '라멘',
      address: '서울 성동구 성수동2가 [주소]',
      neighborhood: '성수동2가',
      regionSido: '서울',
      regionSigungu: '성동구',
      branchLabel: '성수점',
    ),
    NaverPlace(
      placeKey: 'demo-hangeureut-hapjeong',
      name: '한그릇 라멘 합정점',
      category: '라멘',
      address: '서울 마포구 합정동 [주소]',
      neighborhood: '합정동',
      regionSido: '서울',
      regionSigungu: '마포구',
      branchLabel: '합정점',
    ),
  ];

  @override
  Future<List<DemoNaverPlace>> search(String name, String? area) async =>
      places;
}

/// 시연 계정의 접근 토큰을 주는 쪽. [LiveDemoNaverSearch]가 Supabase 없이도 시험되게 떼어 둔다.
abstract interface class DemoAccessToken {
  /// 유효한 접근 토큰. 얻지 못하면 [DemoNaverSearchException]을 던진다.
  Future<String> get();

  /// 서버가 토큰을 받지 않았다. 다음 [get]에서 새로 로그인한다.
  void forget();
}

/// 이메일·비밀번호 로그인 한 번. 성공하면 접근 토큰과 만료 시각(초)을 준다. 세션이 없으면 null.
typedef DemoPasswordSignIn =
    Future<({String accessToken, int? expiresAt})?> Function({
      required String email,
      required String password,
    });

/// 시연 계정으로 한 번 로그인해 토큰을 들고 있는다. 만료가 가까우면 다시 로그인한다.
///
/// 로그인은 `signInWithPassword`만 쓴다. 계정을 만드는 `signUp`은 절대 부르지 않는다(시연이 개발 DB에 계정을
/// 만들지 않게). 실제 앱의 가짜 로그인은 계정이 없으면 만들지만, 여기서는 그 갈래를 쓰지 않는다.
class SupabaseDemoAccessToken implements DemoAccessToken {
  SupabaseDemoAccessToken(
    this._account, {
    required DemoPasswordSignIn signIn,
    this.timeout = LiveDemoNaverSearch.timeout,
  }) : _passwordSignIn = signIn;

  /// Supabase 인증으로 로그인하는 것. `signInWithPassword`만 부른다.
  factory SupabaseDemoAccessToken.supabase(
    GoTrueClient auth,
    DemoAccount account,
  ) => SupabaseDemoAccessToken(
    account,
    signIn: ({required email, required password}) async {
      final session = (await auth.signInWithPassword(
        email: email,
        password: password,
      )).session;
      return session == null
          ? null
          : (accessToken: session.accessToken, expiresAt: session.expiresAt);
    },
  );

  final DemoAccount _account;
  final DemoPasswordSignIn _passwordSignIn;
  final Duration timeout;

  String? _token;
  DateTime? _expiresAt;

  // 동시에 두 번 찾아도 로그인은 한 번만 한다.
  Future<String>? _signingIn;

  @override
  Future<String> get() {
    final token = _token;
    final expiresAt = _expiresAt;
    // 만료 1분 전부터는 새로 받는다(요청이 가는 사이에 만료되지 않게).
    if (token != null &&
        (expiresAt == null ||
            DateTime.now()
                .add(const Duration(minutes: 1))
                .isBefore(expiresAt))) {
      return Future.value(token);
    }
    return _signingIn ??= _signIn().whenComplete(() => _signingIn = null);
  }

  Future<String> _signIn() async {
    try {
      ({String accessToken, int? expiresAt})? session;
      Future<void> withPassword({
        required String email,
        required String password,
      }) async {
        session = await _passwordSignIn(email: email, password: password);
      }

      final login = switch (_account) {
        DemoEmailAccount(:final email, :final password) => withPassword(
          email: email,
          password: password,
        ),
        // seed 계정의 이메일·비밀번호는 실제 앱 가짜 로그인이 번호에서 만드는 값이다. 같은 계산을 다시 쓰지 않고
        // 어댑터에 로그인 함수만 넘겨 그대로 쓴다(어댑터의 `signUp` 갈래는 `.supabase`에만 있어 여기선 타지 않는다).
        DemoSeedStoreAccount(:final phoneDigits) =>
          FakeSignInAdapter(signInDevAccount: withPassword).verifyPhoneCode(
            phoneDigits: phoneDigits,
            code: FakeSignInAdapter.devCode,
          ),
      };
      await login.timeout(timeout);
      final got = session;
      if (got == null) {
        throw const DemoNaverSearchException(
          DemoNaverSearchProblem.unreachable,
        );
      }
      _token = got.accessToken;
      final at = got.expiresAt;
      _expiresAt = at == null
          ? null
          : DateTime.fromMillisecondsSinceEpoch(at * 1000);
      return got.accessToken;
    } on DemoNaverSearchException {
      rethrow;
    } catch (_) {
      // 비밀번호가 틀렸거나 계정이 없거나 Supabase에 닿지 못했다. 시연 화면에는 연결 실패로만 보인다
      // (계정 값을 드러내지 않게).
      throw const DemoNaverSearchException(DemoNaverSearchProblem.unreachable);
    }
  }

  @override
  void forget() {
    _token = null;
    _expiresAt = null;
  }
}

/// 로컬 NestJS 서버의 `GET /stores/me/naver-search`로 실제 네이버 검색을 한다. 읽기만 하고 가게는 만들지 않는다
/// (`POST /stores/me/from-naver`는 부르지 않는다. 시연의 "이 가게로 페이지 만들기"는 화면만 넘긴다).
class LiveDemoNaverSearch implements DemoNaverSearch {
  LiveDemoNaverSearch({
    required String apiBaseUrl,
    required this.token,
    http.Client? client,
  }) : _base = apiBaseUrl.endsWith('/')
           ? apiBaseUrl.substring(0, apiBaseUrl.length - 1)
           : apiBaseUrl,
       _client = client ?? http.Client();

  /// 요청 하나(로그인 포함)가 기다리는 최대 시간. 시연 중 버튼이 `찾는 중이에요`로 멈춰 있지 않게 한다.
  static const timeout = Duration(seconds: 10);

  final String _base;

  /// 시연 계정의 접근 토큰을 주는 쪽.
  final DemoAccessToken token;
  final http.Client _client;

  @override
  Future<List<DemoNaverPlace>> search(String name, String? area) async {
    final accessToken = await token.get();
    final uri = Uri.parse('$_base/stores/me/naver-search').replace(
      queryParameters: {
        'name': name,
        if (area != null && area.isNotEmpty) 'area': area,
      },
    );
    final http.Response response;
    try {
      response = await _client
          .get(uri, headers: {'Authorization': 'Bearer $accessToken'})
          .timeout(timeout);
    } catch (_) {
      throw const DemoNaverSearchException(DemoNaverSearchProblem.unreachable);
    }
    final status = response.statusCode;
    if (status == 401 || status == 403) {
      // 토큰이 거절됐거나(401) 시연 계정이 가게(STORE) 역할이 아니다(403: 서버 assertStoreRole). 다음에 새로 로그인한다.
      token.forget();
      throw const DemoNaverSearchException(DemoNaverSearchProblem.rejected);
    }
    if (status == 429) {
      throw const DemoNaverSearchException(DemoNaverSearchProblem.rateLimited);
    }
    if (status < 200 || status >= 300) {
      throw const DemoNaverSearchException(DemoNaverSearchProblem.unreachable);
    }
    try {
      final body = jsonDecode(utf8.decode(response.bodyBytes)) as List<dynamic>;
      return [for (final item in body) _place(item as Map<String, dynamic>)];
    } catch (_) {
      throw const DemoNaverSearchException(DemoNaverSearchProblem.unreachable);
    }
  }

  // 서버 `NaverPlaceCandidateModel`의 키(camelCase) 그대로 읽는다.
  static DemoNaverPlace _place(Map<String, dynamic> json) => NaverPlace(
    placeKey: json['placeKey'] as String,
    name: json['name'] as String,
    category: json['category'] as String?,
    address: json['address'] as String,
    neighborhood: json['neighborhood'] as String?,
    regionSido: json['regionSido'] as String?,
    regionSigungu: json['regionSigungu'] as String?,
    branchLabel: json['branchLabel'] as String?,
  );
}
