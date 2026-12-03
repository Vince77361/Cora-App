import 'package:cora_api/api.dart' as api;

import '../domain/place_link_card.dart';

/// 서버 줄 하나를 도메인 카드로. 모르는 상태는 대기로 보지 않고 거절로 본다(잘못 띄우는 것보다 안 띄우는 쪽이
/// 안전하다).
PlaceLinkCard placeLinkCardFromWire(api.PlaceLinkCardModel m) => PlaceLinkCard(
  id: m.id,
  status: switch (m.status) {
    api.PlaceLinkCardStatus.PENDING => PlaceLinkStatus.pending,
    api.PlaceLinkCardStatus.LINKED => PlaceLinkStatus.linked,
    _ => PlaceLinkStatus.rejected,
  },
  refName: m.refName,
  refAddress: m.refAddress,
  postUrl: m.postUrl,
  storeName: m.storeName,
);
