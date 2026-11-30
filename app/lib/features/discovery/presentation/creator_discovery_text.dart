import '../domain/discovery_card.dart';

/// 크리에이터의 발견(08) 문구. 캔버스(CreatorDiscover) 글자 그대로이고, 아래 표시한 것만 캔버스에 없어
/// 계획·설계의 문구를 쓴다.
abstract final class CreatorDiscoveryTexts {
  // 08 카드. 캔버스는 `내 원칙과 맞는 캠페인 {pos}`이고 pos는 `1 / 4`(슬래시 양옆 공백)이다.
  static String badge(int position, int total) =>
      '내 원칙과 맞는 캠페인 $position / $total';

  // 알림 문구(캔버스 08). 01과 `넘겼어요`·`하트를 보냈어요`의 상대 이름이 다르다. 넘김 알림은 단추 없이
  // 문구만 띄운다(2026-11-30 설계 3.2).
  // [제안] 캔버스의 `브랜드에는`을 광고주 통합(2026-11-26)에 맞춰 `광고주에게는`으로 바꿨다.
  static const passToast = '넘겼어요. 광고주에게는 알리지 않아요.';

  /// 캔버스 밖: 08의 시안이 없어 01(`M19G1Heart`)의 문구에 상대 이름만 브랜드로 바꾼다. 08에서는 더 쓰지
  /// 않고 받은 제안(10)만 쓴다.
  static const likeToast = '하트를 보냈어요. 브랜드도 고르면 알려드려요.';

  /// 카드의 접근성 이름(캔버스 `aria-label`).
  static String cardLabel(String name) => '$name 오퍼 상세 보기';

  // [제안] 캔버스 밖(2026-11-25 설계): 가게 둘을 한 화면에 보이는 짝 카드의 문구.
  static const pairBadge = '마음에 드는 가게를 눌러 보세요';

  /// 짝 카드를 오른쪽·위로 밀거나 하트·저장 버튼을 눌렀을 때. 어느 가게인지 알 수 없어 카드는 제자리로 돌아온다.
  static const pairPickHint = '두 가게 중 하나를 눌러 골라 주세요.';
  static const pairLabel = '가게 두 곳';
  static const pairHalfHint = '두 번 눌러 가게 자세히 보기';

  /// 짝 카드 반쪽의 접근성 이름. `{가게 이름}, {보상 줄}` 뒤에 다른 시·도면 `, {시·도}`를 붙인다.
  static String pairHalfLabel(StoreCard card) => [
    card.store.name,
    if (card.rewardLine != null && card.rewardLine!.isNotEmpty)
      card.rewardLine!,
    if (card.otherSido != null) card.otherSido!,
  ].join(', ');

  /// 캔버스 밖: 이미 지원했거나 오퍼가 온 가게를 오른쪽으로 밀었을 때(서버 409). 지원했다고 말하지 않는다.
  static const alreadyAppliedToast = '이미 지원한 가게예요.';

  // 가게 카드를 오른쪽으로 밀면(가게 흐름 개정의 `조건 그대로 지원`과 같은 호출, 계획의 문구).
  static const appliedToast = '지원했어요. 광고주가 고르면 오퍼가 도착해요.';

  // 다 봤을 때(캔버스 08 + F8 모양)
  static const allSeenTitle = '오늘 맞는 캠페인을 모두 봤어요.';
  static const allSeenBody = '협업 원칙을 다듬으면 더 잘 맞는 캠페인이 올라와요.';
  static const allSeenAction = '협업 원칙 다듬기';

  // 원칙이 없을 때 화면 위 띠(계획의 문구, 캔버스에 없다)
  static const principlesBanner = '협업 원칙을 정하면 브랜드에게 보여요.';
  static const principlesBannerAction = '정하기';

  // 캔버스와 계획에 없는 문구: 불러오기 실패 안내와 빈 목록.
  static const loadFailedTitle = '추천을 불러오지 못했어요';
  static const emptyTitle = '아직 추천할 캠페인이 없어요.';
  static const emptyBody = '협업 원칙을 다듬으면 더 잘 맞는 캠페인이 올라와요.';
}
