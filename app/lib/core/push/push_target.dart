import '../../features/notifications/presentation/notification_routes.dart';
import '../../features/onboarding/domain/user_role.dart';
import '../navigation/role_entry.dart';

/// 푸시를 눌렀을 때 갈 앱 경로. 알림함 줄을 눌렀을 때와 같은 표(`locationFor`)를 쓴다.
///
/// 모르는 [targetKind], 필요한 [targetId]가 없는 알림, 이 [role]에 화면이 없는 알림(없어진 화면의 옛 알림)은
/// 역할의 첫 화면으로 간다. 알림함 줄은 이런 경우 읽음으로만 바뀌지만, 푸시를 눌러 앱을 연 사람에게는 빈 반응보다 첫 화면이 낫다.
String? pushTargetToLocation({
  required String targetKind,
  String? targetId,
  required UserRole role,
}) => locationFor(targetKind, targetId, role) ?? roleHomePath(role);
