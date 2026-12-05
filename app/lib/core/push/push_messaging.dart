import '../../features/onboarding/domain/user_role.dart';

/// 푸시를 받는 기기의 종류. 서버의 `DevicePlatform`과 일대일이다.
enum PushPlatform { ios, android }

/// 알림을 눌러 앱을 연 사건. 서버가 푸시의 데이터로 실은 값(`notificationId`, `targetKind`, `targetId`, `role`)이다.
class PushTap {
  const PushTap({
    required this.targetKind,
    this.targetId,
    this.role,
    this.notificationId,
  });

  /// 푸시 데이터(문자열 값의 맵)에서 읽는다. 종류가 없거나 모르는 모양이면 null이다.
  ///
  /// 서버는 값이 없는 키(알림함에 안 남는 알림의 `notificationId`, 대상 없는 알림의 `targetId`)를 보내지 않는다.
  /// 빈 문자열도 없는 것으로 본다.
  static PushTap? fromData(Map<String, Object?> data) {
    final kind = _text(data['targetKind']);
    if (kind == null) return null;
    return PushTap(
      targetKind: kind,
      targetId: _text(data['targetId']),
      role: switch (_text(data['role'])) {
        'STORE' => UserRole.store,
        'CREATOR' => UserRole.creator,
        _ => null,
      },
      notificationId: _text(data['notificationId']),
    );
  }

  static String? _text(Object? value) =>
      value is String && value.isNotEmpty ? value : null;

  /// 서버가 정한 이동 대상 종류. 알림함 줄의 `target.kind`와 같은 표를 쓴다.
  final String targetKind;
  final String? targetId;

  /// 알림을 받은 역할. 알 수 없으면 null이고, 그때는 지금 역할로 연다.
  final UserRole? role;

  /// 알림함 줄의 ID. 알림함에 남지 않는 종류는 null이다.
  final String? notificationId;
}

/// 푸시 서비스(기기 토큰, 기기 권한, 알림 탭)를 감싼 포트. 실제 구현은 푸시 SDK를 붙이는 쪽이 만들고,
/// 지금은 [FakePushMessaging]만 있다. 화면과 ViewModel은 이 포트만 안다.
abstract class PushMessaging {
  PushPlatform get platform;

  /// 지금 기기의 푸시 토큰. 아직 받지 못했거나(권한 전, 가짜) 읽지 못하면 null. 던지지 않는다.
  Future<String?> token();

  /// 토큰이 바뀔 때마다(설치 직후 첫 발급 포함) 새 토큰.
  Stream<String> get tokenRefreshes;

  /// 기기의 알림 권한 창을 띄운다. 허용했으면 true. 이미 정해져 있으면 창 없이 그 결과를 돌려준다.
  Future<bool> requestPermission();

  /// 앱이 꺼진 상태에서 알림을 눌러 켜졌다면 그 알림. 한 번만 값이 있고 이후에는 null이다.
  Future<PushTap?> initialTap();

  /// 앱이 켜진(백그라운드 포함) 상태에서 알림을 누를 때마다.
  Stream<PushTap> get taps;
}
