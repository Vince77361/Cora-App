import 'package:cora_api/api.dart' as api;

import '../../../core/network/api_error.dart';
import '../../offer_terms/data/offer_terms_from_wire.dart';
import '../../proposals/domain/proposal.dart' show EndReason;
import '../../store_browse/data/api_store_browse_repository.dart'
    show summaryFromWire;
import '../domain/offer_kind.dart';
import '../domain/offer_view.dart';
import '../domain/received_offer.dart';
import '../domain/received_offers_repository.dart';

/// 생성된 API 클라이언트(`cora_api`)로 받은 오퍼를 읽고 답한다. 생성된 타입은 이 파일 밖으로
/// 내보내지 않는다.
class ApiReceivedOffersRepository implements ReceivedOffersRepository {
  ApiReceivedOffersRepository(api.ApiClient client)
    : _offers = api.OffersApi(client);

  final api.OffersApi _offers;

  /// 진행 중 탭은 오퍼가 아니라 협업 목록을 쓴다(`collaboration` 기능). 서버의 `tab=active`는 앱이 더는
  /// 부르지 않는다.
  @override
  Future<List<ReceivedOffer>> fetchNew() => _guard(() async {
    final rows = await _offers.listReceivedOffers(api.ReceivedOfferTab.new_);
    if (rows == null) throw const ReceivedOffersFailure();
    return [for (final m in rows) _fromModel(m)];
  });

  @override
  Future<void> accept(String id, int version) => _guard(
    () => _offers.acceptOffer(id, api.AcceptOfferDto(version: version)),
  );

  @override
  Future<void> decline(String id, EndReason reason) => _guard(
    () => _offers.declineOffer(
      id,
      declineOfferDto: api.DeclineOfferDto(reason: _reasonToWire(reason)),
    ),
  );

  @override
  Future<void> undoDecline(String id) =>
      _guard(() => _offers.undoDeclineOffer(id));

  @override
  Future<void> markSeen(String id, int version) => _guard(
    () => _offers.markOfferSeen(id, api.MarkSeenDto(version: version)),
  );

  static Future<T> _guard<T>(Future<T> Function() call) async {
    try {
      return await call();
    } on ReceivedOffersFailure {
      rethrow;
    } catch (error) {
      final e = ApiError.from(error);
      // 최신 번호를 모르는 STALE_VERSION은 이미 처리된 오퍼와 같게 다룬다(목록을 새로 읽는다).
      throw ReceivedOffersFailure(
        conflict: e.isConflict || (e.isStaleVersion && e.latestVersion == null),
        staleVersion: e.isStaleVersion ? e.latestVersion : null,
        // 409의 서버 문구는 화면에 그대로 보인다(예: 납품일이 너무 가까워 수락할 수 없어요).
        message: e.isConflict ? e.message : null,
      );
    }
  }

  /// 이유 없이 거절해도 `NO_REASON`을 그대로 보낸다(서버는 이유가 없으면 같은 값으로 본다). 앱의 [EndReason]에
  /// 없는 `BLOCKED`는 서버가 거절 이유로 받지 않으므로 보낼 길이 없다.
  static api.OfferEndReason _reasonToWire(EndReason r) => switch (r) {
    EndReason.schedule => api.OfferEndReason.SCHEDULE,
    EndReason.terms => api.OfferEndReason.TERMS,
    EndReason.otherPartner => api.OfferEndReason.OTHER_PARTNER,
    EndReason.noReason => api.OfferEndReason.NO_REASON,
  };

  static ReceivedOffer _fromModel(api.ReceivedOfferModel m) => ReceivedOffer(
    id: m.id,
    store: summaryFromWire(m.store),
    storeIntro: m.storeIntro,
    bestShootingTime: m.bestShootingTime,
    terms: offerTermsFromWire(
      m.terms,
    ).withDeliveryDueDate(deliveryDateFromWire(m.deliveryDueDate)),
    view: switch (m.view) {
      api.OfferView.ACCEPTED => OfferView.accepted,
      api.OfferView.DECLINED => OfferView.declined,
      api.OfferView.EXPIRED => OfferView.expired,
      api.OfferView.CANCELLED => OfferView.cancelled,
      _ => OfferView.waiting,
    },
    receivedAt: m.receivedAt,
    version: m.version,
    kind: m.kind == api.OfferKind.BID ? OfferKind.bid : OfferKind.standard,
    respondDueAt: m.respondDueAt,
    canUndoDecline: m.canUndoDecline,
    needsInstagram: m.needsInstagram,
    myTurn: m.myTurn,
  );
}
