import 'package:cora_api/api.dart' as api;

import '../../../core/network/api_error.dart';
import '../domain/place_link_card.dart';
import 'place_link_card_from_wire.dart';
import '../domain/place_link_repository.dart';

/// 생성된 API 클라이언트(`cora_api`)로 확인 카드를 주고받는다. 생성된 타입은 이 파일 밖으로 내보내지 않는다.
class ApiPlaceLinkRepository implements PlaceLinkRepository {
  ApiPlaceLinkRepository(api.ApiClient client)
    : _api = api.PlaceLinksApi(client);

  final api.PlaceLinksApi _api;

  @override
  Future<List<PlaceLinkCard>> pending() => _guard(() async {
    final result = await _api.listMyPendingPlaceLinks();
    if (result == null) throw const PlaceLinkFailure();
    return [for (final item in result.items) placeLinkCardFromWire(item)];
  });

  @override
  Future<PlaceLinkCard> confirm(String id) =>
      _guardCard(() => _api.confirmMyPlaceLink(id));

  @override
  Future<PlaceLinkCard> reject(String id) =>
      _guardCard(() => _api.rejectMyPlaceLink(id));

  @override
  Future<PlaceLinkCard> unlink(String id) =>
      _guardCard(() => _api.unlinkMyPlaceLink(id));

  Future<PlaceLinkCard> _guardCard(
    Future<api.PlaceLinkCardModel?> Function() call,
  ) => _guard(() async {
    final model = await call();
    if (model == null) throw const PlaceLinkFailure();
    return placeLinkCardFromWire(model);
  });

  /// 어떤 실패든 [PlaceLinkFailure] 하나로 모은다. 서버 문구는 4xx일 때만 담는다: 5xx 본문에는 내부 사정이
  /// 섞일 수 있어 화면에 보이지 않는다.
  static Future<T> _guard<T>(Future<T> Function() call) async {
    try {
      return await call();
    } on PlaceLinkFailure {
      rethrow;
    } catch (error) {
      final e = ApiError.from(error);
      final status = e.status;
      throw PlaceLinkFailure(
        isConflict: e.isConflict,
        isNotFound: e.isNotFound,
        message: status != null && status >= 400 && status < 500
            ? e.message
            : null,
      );
    }
  }
}
