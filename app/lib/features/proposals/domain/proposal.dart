import '../../negotiation/domain/negotiation_repository.dart' show DropReason;
import '../../offer_terms/domain/offer_terms.dart';
import '../../offers/domain/offer_view.dart';
import 'offer_version.dart';

/// 제안함의 두 탭.
enum ProposalTab { active, ended }

/// 제안함 묶음. 진행 중 탭은 [myTurn] → [waiting], 종료 탭은 [ended]다.
enum ProposalGroup { myTurn, waiting, ended }

/// 끝난 제안의 갈래. 합의해 협업이 생겼거나, 사유를 골라 끝냈거나, 기한이 지났다.
enum ProposalEndKind { agreed, ended, expired }

/// 제안을 끝낼 때 고르는 사유 네 가지.
enum EndReason { schedule, terms, otherPartner, noReason }

/// 앞 판본과 달라진 항목. 화면이 보여 주는 순서다.
enum ProposalField {
  format,
  voucher,
  fixedCash,
  viewPay,
  usageRights,
  deliveryDueDate,
  idea,
  principles,
  series,
}

/// 제안함(F3)의 줄 하나. 가게 오퍼의 줄([OfferInboxRow])과 브랜드 계약의 줄([BrandContractRow])이 한 목록에 섞인다.
/// 화면은 이 둘의 공통 칸(이름, 사진, 묶음, 끝난 갈래)만 쓰고, 줄을 누르면 갈래마다 다른 곳을 연다.
sealed class InboxRow {
  /// 상대의 이름. 사장님에게는 크리에이터, 크리에이터에게는 가게나 브랜드, 브랜드에게는 크리에이터다.
  String get name;
  String? get photoUrl;

  /// 서버가 내 차례인지 묶음까지 정해서 준다.
  ProposalGroup get group;
  ProposalEndKind? get endKind;
}

/// 가게 오퍼의 줄.
typedef OfferInboxRow = ProposalRow;

/// 제안함의 줄 하나(가게 오퍼). 서버가 내 차례인지 묶음까지 정해서 준다.
final class ProposalRow implements InboxRow {
  const ProposalRow({
    required this.offerId,
    required this.name,
    required this.group,
    required this.format,
    required this.pieces,
    required this.version,
    this.photoUrl,
    this.counter = false,
    this.daysLeft,
    this.endKind,
    this.endReason,
    this.endedByMyBlock = false,
    this.collaborationId,
    this.seenByCounterpart = false,
  });

  final String offerId;

  /// 상대의 이름. 사장님에게는 크리에이터, 크리에이터에게는 가게다.
  @override
  final String name;
  @override
  final String? photoUrl;
  @override
  final ProposalGroup group;
  final ContentFormat format;
  final int pieces;

  /// 최신 판본의 번호.
  final int version;

  /// 상대가 쓴 최신 판본이 2번 이상이다(역제안).
  final bool counter;

  /// 상대 대기일 때 남은 응답 기한(올림). 하루가 안 남았으면 0.
  final int? daysLeft;
  @override
  final ProposalEndKind? endKind;
  final EndReason? endReason;

  /// 내가 차단해서 끝난 제안이다. 서버는 차단 사유를 차단한 쪽에게만 보낸다. [EndReason]에 넣지 않는 것은 종료 시트가
  /// `EndReason.values`로 선택지를 그려서다(차단은 사람이 고르는 사유가 아니다).
  final bool endedByMyBlock;

  /// 합의해 만들어진 협업. 합의 전이면 null.
  final String? collaborationId;

  /// 내가 쓴 최신 판본을 상대가 열어 봤다(보낸 쪽에게만 true). 새 판본을 내면 서버가 false로 돌린다.
  final bool seenByCounterpart;
}

/// 브랜드 계약(캠페인 협업)의 줄. 가게 오퍼와 달리 응답 기한 꼬리가 없고, 끝난 갈래는 `합의 완료`와 `끝남` 둘이다.
final class BrandContractRow implements InboxRow {
  const BrandContractRow({
    required this.collaborationId,
    required this.name,
    required this.group,
    required this.format,
    required this.pieces,
    required this.version,
    this.photoUrl,
    this.counter = false,
    this.endKind,
    this.myDropReason,
  });

  final String collaborationId;

  /// 상대의 이름. 브랜드에게는 크리에이터, 크리에이터에게는 브랜드다.
  @override
  final String name;
  @override
  final String? photoUrl;
  @override
  final ProposalGroup group;
  final ContentFormat format;
  final int pieces;

  /// 최신 판본의 번호.
  final int version;

  /// 상대가 쓴 최신 판본이 2번 이상이다(역제안).
  final bool counter;

  /// 끝난 줄의 갈래: 합의 완료나 끝남. 진행 중이면 null.
  @override
  final ProposalEndKind? endKind;

  /// 내가 협의를 그만뒀을 때 고른 이유. 상대가 그만뒀으면 null이다(상대의 이유는 알리지 않는다).
  final DropReason? myDropReason;
}

/// 제안 상세에 보이는 상대.
class ProposalPerson {
  const ProposalPerson({required this.name, this.photoUrl});

  final String name;
  final String? photoUrl;
}

/// 제안 상세. 당사자 둘 다 읽는다.
class ProposalDetail {
  const ProposalDetail({
    required this.offerId,
    required this.myParty,
    required this.group,
    required this.status,
    required this.counterpart,
    required this.storeId,
    required this.storeName,
    required this.latest,
    required this.expiresAt,
    required this.feeRate,
    this.recruitLine,
    this.previous,
    this.changed = const {},
    this.needsInstagram = false,
    this.endKind,
    this.endReason,
    this.endedByMyBlock = false,
    this.collaborationId,
    this.seenAt,
  });

  final String offerId;
  final ProposalParty myParty;
  final ProposalGroup group;
  final OfferView status;

  /// 상대. 사장님에게는 크리에이터, 크리에이터에게는 가게의 사장님이다(이름과 사진은 가게의 것).
  final ProposalPerson counterpart;
  final String storeId;
  final String storeName;

  /// 가게의 한 줄 모집 문구. 없을 수 있다.
  final String? recruitLine;
  final OfferVersion latest;
  final OfferVersion? previous;
  final Set<ProposalField> changed;
  final DateTime expiresAt;

  /// 결제 때 더해지는 수수료율(%). 사장님에게만 보인다.
  final int feeRate;

  /// 답을 기다리는 제안이고 조회수 수당이 켜져 있는데 크리에이터가 인스타그램을 연동하지 않았다.
  final bool needsInstagram;
  final ProposalEndKind? endKind;
  final EndReason? endReason;

  /// 내가 차단해서 끝난 제안이다([ProposalRow.endedByMyBlock]과 같다).
  final bool endedByMyBlock;
  final String? collaborationId;

  /// 상대가 내가 쓴 최신 판본을 처음 연 시각. 아직 안 봤거나 받는 쪽이면 null이다. 서버는 제안이 끝난 뒤에도 값을
  /// 남겨 두므로 화면이 언제 보일지 정한다.
  final DateTime? seenAt;

  bool get myTurn => group == ProposalGroup.myTurn;
  bool get waiting => group == ProposalGroup.waiting;
  bool get ended => group == ProposalGroup.ended;
}
