/// 결정을 받는 대상의 종류. 크리에이터는 08에서 가게만 본다.
///
/// [campaign]은 08에서는 더 나오지 않지만, 대화의 메시지 요청·보관함·관심(03)의 옛 브랜드 갈래가 아직 이
/// 값으로 결정을 보내고 읽는다. 그 갈래들을 지울 때 함께 지운다.
enum DiscoveryTargetKind { creator, campaign, store }

/// 관심·넘김·보류를 보내는 대상 하나.
class DiscoveryTarget {
  const DiscoveryTarget(this.kind, this.id);

  const DiscoveryTarget.creator(String id)
    : this(DiscoveryTargetKind.creator, id);
  const DiscoveryTarget.campaign(String id)
    : this(DiscoveryTargetKind.campaign, id);
  const DiscoveryTarget.store(String id) : this(DiscoveryTargetKind.store, id);

  final DiscoveryTargetKind kind;
  final String id;

  @override
  bool operator ==(Object other) =>
      other is DiscoveryTarget && other.kind == kind && other.id == id;

  @override
  int get hashCode => Object.hash(kind, id);
}
