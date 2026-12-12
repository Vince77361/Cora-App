import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'instagram_connection.dart';

/// 인스타그램 연동을 읽고 연결하는 포트.
abstract class InstagramRepository {
  /// 연동된 계정. 없으면 null.
  Future<InstagramConnection?> fetch();

  /// 인스타그램 승인 화면 주소와 이 시도의 `state`를 받는다(실제 연동에서 앱이 열 주소).
  Future<InstagramConnectStart> begin();

  /// 승인 뒤 받은 [code]와 [state]로 연결을 마친다. [state]는 서버가 이 사용자에게 낸 것이어야 한다.
  /// 개발용 가짜 연동에서는 [code]가 연결할 계정 아이디다.
  Future<InstagramConnection> complete({
    required String code,
    required String state,
  });
}

/// 연결 시작의 결과. [connectUrl]은 앱이 외부 브라우저로 열 승인 주소다.
class InstagramConnectStart {
  const InstagramConnectStart({required this.connectUrl, required this.state});

  final String connectUrl;

  /// 서버가 서명해 낸 1회용 값. 승인 뒤 돌아온 딥링크의 `state`와 함께 연결을 마칠 때 되돌려 준다.
  /// 승인 주소의 쿼리에 실려 있어서 거기서 읽는다.
  final String state;
}

/// 서버에 닿지 못했거나 서버가 거절했다. [message]는 서버가 화면에 그대로 보이라고 보낸 문구(4xx일
/// 때만)이고, 없으면 화면이 일반 문구를 쓴다.
class InstagramFailure implements Exception {
  const InstagramFailure({this.message, this.personalAccount = false});

  final String? message;

  /// 개인 계정이라 연동이 거절됐다(서버가 409로 안내 문구를 보낸다). 대표 게시물 화면이 개인 계정 안내를 보인다.
  final bool personalAccount;

  @override
  String toString() => 'InstagramFailure()';
}

/// 기본값은 일부러 던진다. main.dart가 API 구현으로, 테스트가 가짜로 바꿔 끼운다.
final instagramRepositoryProvider = Provider<InstagramRepository>(
  (ref) => throw UnimplementedError(
    'instagramRepositoryProvider must be overridden',
  ),
);
