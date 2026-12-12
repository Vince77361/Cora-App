import 'package:cora/features/instagram_connect/domain/instagram_connection.dart';
import 'package:cora/features/instagram_connect/domain/instagram_repository.dart';

/// 손으로 쓴 가짜 인스타그램 저장소. 가짜 연결은 입력한 아이디를 그대로 연결한다(서버의 가짜 어댑터처럼).
/// 서버처럼 `begin`이 낸 `state`가 아니면 연결을 거절한다(남의 state·지어낸 state 흉내).
class FakeInstagramRepository implements InstagramRepository {
  FakeInstagramRepository({this.connection});

  InstagramConnection? connection;

  /// 설정하면 연결이 이 오류로 실패한다.
  InstagramFailure? failComplete;

  /// 설정하면 연결 시작이 이 오류로 실패한다.
  InstagramFailure? failBegin;
  bool failFetch = false;

  /// 연결이 끝난 직후 부른다(서버가 오퍼의 `needsInstagram`을 바꾸는 것을 흉내 내려고).
  void Function()? onConnected;

  int beginCalls = 0;
  final completed = <String>[];
  final completedStates = <String>[];
  final _issuedStates = <String>[];

  /// 마지막으로 `begin`이 낸 state.
  String? get lastState => _issuedStates.isEmpty ? null : _issuedStates.last;

  @override
  Future<InstagramConnection?> fetch() async {
    if (failFetch) throw const InstagramFailure();
    return connection;
  }

  @override
  Future<InstagramConnectStart> begin() async {
    beginCalls++;
    final error = failBegin;
    if (error != null) throw error;
    final state = 'state-$beginCalls';
    _issuedStates.add(state);
    return InstagramConnectStart(
      connectUrl: 'https://api.instagram.test/oauth/authorize?state=$state',
      state: state,
    );
  }

  @override
  Future<InstagramConnection> complete({
    required String code,
    required String state,
  }) async {
    final error = failComplete;
    if (error != null) throw error;
    if (!_issuedStates.contains(state)) {
      throw const InstagramFailure(message: '연결을 다시 시작해 주세요.');
    }
    completed.add(code);
    completedStates.add(state);
    connection = InstagramConnection(
      handle: code.replaceFirst('@', '').toLowerCase(),
      followers: 1200,
    );
    onConnected?.call();
    return connection!;
  }
}
