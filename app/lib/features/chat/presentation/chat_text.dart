import '../../../core/time/kst.dart';
import '../../negotiation/domain/negotiation_repository.dart' show DropReason;
import '../../negotiation/domain/terms_version.dart';
import '../../offer_terms/domain/offer_terms.dart' show OfferTerms;
import '../../offer_terms/presentation/offer_terms_text.dart';
import '../domain/chat_repository.dart' show ReportReason;
import '../domain/conversation.dart';

/// 대화 목록과 메시지 요청(11)의 고정 문구. 캔버스 11과 5번 계획 Task 9의 화면 문구 그대로다.
abstract final class ChatTexts {
  static const listTitle = '대화';
  static String requestGroup(int count) => '메시지 요청 $count';

  /// 내가 보낸 요청이 아직 답을 받지 못했을 때, 거절됐을 때, 방이 닫혔을 때 줄의 마지막 메시지 자리.
  static const waitingForAccept = '수락을 기다리고 있어요';
  static const notOpened = '대화가 열리지 않았어요.';
  static const closed = '대화가 종료됐어요.';
  static const noMessages = '아직 메시지가 없어요.';

  static const emptyTitle = '아직 대화가 없어요.';
  static const emptyDescription = '서로 관심이 닿거나 오퍼가 수락되면 대화가 열려요.';
  static const loadFailedTitle = '대화를 불러오지 못했어요';
  static const loadFailedDescription = '연결이 불안정해요. 잠시 뒤 다시 시도해 주세요.';
  static const mutedLabel = '알림 꺼짐';

  // 11
  static const requestTitle = '메시지 요청';
  static const summaryDeliverable = '제작물';
  static const summaryFee = '제작비';
  static const summaryShooting = '촬영';
  static const requestNotice =
      '대화를 열어도 조건을 수락한 게 아니에요. 위 숫자는 협의 중인 제안이에요. 대화를 열기 전에는 내 연락처가 공개되지 않아요. 수락 후에도 대화 관리에서 차단하거나 신고할 수 있어요.';
  static const decline = '요청 거절';
  static const open = '대화 열기';
  static const declineConfirmTitle = '요청을 거절할까요?';
  static const declineConfirmBody = '상대에게는 대화가 열리지 않았다고만 보여요.';
  static const declineAction = '거절하기';
  static const declineCancel = '취소';

  // D3 대화방(NChatThread / DarkNChatThread)
  static const back = '뒤로';
  static const manage = '대화 관리';
  static const composerHint = '메시지를 입력하세요';
  static const composerLabel = '메시지';
  static const sendLabel = '보내기';
  static const attachLabel = '콘텐츠 카드 보내기';
  static const attachMenuLabel = '보낼 카드';
  static const attachMyCard = '내 콘텐츠 카드';
  static const attachTerms = '조건 수정 제안';
  static const contentCard = '콘텐츠 카드';
  static const mute = '알림 끄기';
  static const unmute = '알림 켜기';
  static const block = '차단하기';
  static const report = '신고하기';
  static const drop = '협의 그만두기';
  static const menuClose = '닫기';
  static const likeCampaign = '관심 보내기';
  static const emptyRoom = '첫 메시지를 보내 보세요.';
  static const tooLong = '1,000자까지 보낼 수 있어요.';
  static const sendFailed = '보내지 못했어요';
  static const resend = '다시 보내기';
  static const composerWaiting = '상대가 수락하면 대화를 이어갈 수 있어요.';
  static const composerBlocked = '차단한 대화예요.';

  // 제안 단계 오퍼 방(설계 2026-11-25 5.3 [제안])
  static const viewProposal = '제안 보기';
  static const offerMyTurn = '내가 응답할 차례';
  static const offerWaiting = '상대 대기';
  static const composerOfferEnded = '제안이 종료돼 대화를 보낼 수 없어요.';

  // 차단 확인 시트
  static String blockTitle(String name) => '$name님을 차단할까요?';
  static const blockBody = '이 대화방에서 서로 메시지를 보낼 수 없고, 추천에도 나오지 않아요.';
  static const blockConfirm = '차단하기';
  static const blockCancel = '취소';
  static const blockConflict = '진행 중인 협업이 있어요. 문의하기로 알려 주세요.';

  // 신고 시트
  static const reportTitle = '신고하기';
  static const reportSpam = '광고·스팸';
  static const reportAbuse = '부적절한 말';
  static const reportFraud = '사기 의심';
  static const reportOther = '기타';
  static const reportDetail = '자세한 내용 (선택)';
  static const reportSubmit = '신고하기';
  static const reportDone = '신고를 접수했어요.';
  static const reportAlready = '이미 신고했어요.';

  /// 신고 설명의 최대 글자 수. 서버도 같은 값으로 거른다(UTF-16 단위로 세어도 넘지 않게 앱도 그렇게 센다).
  static const reportDetailMax = 500;

  // 협의 그만두기 시트
  static const dropTitle = '협의를 그만둘까요?';
  static const dropBody = '상대에게는 이유를 알리지 않아요.';
  static const dropSchedule = '일정이 맞지 않아요';
  static const dropBudget = '예산이 맞지 않아요';
  static const dropDirection = '방향이 달라요';
  static const dropOther = '기타';
  static const dropConfirm = '그만두기';
  static const dropKeep = '계속 협의하기';

  /// 캔버스 밖: 차단·신고·그만두기가 연결이나 서버 문제로 실패했을 때(시트 안에 보인다).
  static const actionFailed = '처리하지 못했어요. 다시 시도해 주세요.';

  /// 한 번에 보낼 수 있는 글자 수(코드 포인트). 서버도 같은 값으로 거른다.
  static const messageMax = 1000;

  /// 캔버스 밖: 대화방을 읽지 못했을 때, 관심 보내기·알림 끄기·콘텐츠 카드 보내기에 실패했을 때, 관심을 보낸 뒤.
  static const threadLoadFailed = '대화방을 불러오지 못했어요';
  static const likeFailed = '관심을 보내지 못했어요. 다시 시도해 주세요.';
  static const likeSent = '관심 보냄';
  static const muteFailed = '알림 설정을 바꾸지 못했어요. 다시 시도해 주세요.';
  static const cardFailed = '콘텐츠 카드를 보내지 못했어요. 다시 시도해 주세요.';

  /// 캔버스 밖: 요청을 읽지 못했을 때와 수락·거절에 실패했을 때.
  static const requestLoadFailed = '메시지 요청을 불러오지 못했어요';
  static const requestActionFailed = '처리하지 못했어요. 다시 시도해 주세요.';
  static const requestAlreadyAnswered = '이미 답한 메시지 요청이에요.';
}

/// `오전 9:05` / `오후 3:20`(한국 시간).
String _clock(DateTime kst) {
  final period = kst.hour < 12 ? '오전' : '오후';
  final hour = kst.hour % 12 == 0 ? 12 : kst.hour % 12;
  return '$period $hour:${kst.minute.toString().padLeft(2, '0')}';
}

DateTime _day(DateTime kst) => DateTime.utc(kst.year, kst.month, kst.day);

/// 목록 줄의 시각. 오늘은 `오후 3:20`, 어제는 `어제`, 그 전은 `11월 23일`(한국 시간 기준).
String listTime(DateTime at, DateTime now) {
  final kst = toKst(at);
  final days = _day(toKst(now)).difference(_day(kst)).inDays;
  if (days <= 0) return _clock(kst);
  if (days == 1) return '어제';
  return '${kst.month}월 ${kst.day}일';
}

/// 대화방의 날짜 구분선. 캔버스 D3 그대로 `11월 10일`(한국 시간 기준, 요일 없음).
String dayDivider(DateTime at) => kstMonthDay(at);

/// 메시지 요청(11)의 첫 메시지 시각. `오늘 오후 2:14`, `어제 오후 2:14`, `11월 10일 오후 2:14`.
String requestTime(DateTime at, DateTime now) {
  final kst = toKst(at);
  final days = _day(toKst(now)).difference(_day(kst)).inDays;
  final day = days <= 0
      ? '오늘'
      : days == 1
      ? '어제'
      : '${kst.month}월 ${kst.day}일';
  return '$day ${_clock(kst)}';
}

/// 대화방 머리의 조건 요약 한 줄. `릴스 1편, 35만 원 + 제품, 11월 23일 시작`.
/// 성과 추가가 있으면 `릴스 1편, 35만 원 + 제품 + 성과 추가, 11월 23일 시작`.
String termsSummary(TermsVersion terms) {
  final cash = [
    won(terms.fee),
    if (terms.productProvided) '제품',
    if (terms.performance != null) '성과 추가',
  ].join(' + ');
  final start = '${terms.startDate.month}월 ${terms.startDate.day}일 시작';
  return '${formatLabel(terms.format)} ${terms.pieces}편, $cash, $start';
}

/// 서로 관심 전 대화방 머리의 조건 요약 한 줄. 캠페인의 조건이다. `릴스 1편, 30만 원 + 제품, 11월 16일 시작`.
String campaignSummary(CampaignTerms terms) {
  final cash = [won(terms.fee), if (terms.productProvided) '제품'].join(' + ');
  return '${requestDeliverable(terms)}, $cash, ${terms.startFrom.month}월 ${terms.startFrom.day}일 시작';
}

/// 가게 오퍼 대화방 머리의 보상 줄. 수락된 판본의 보상 요약이다.
String storeHeaderLine(OfferTerms terms) => rewardHeadline(terms.reward);

/// 제안 단계 오퍼 방 머리의 판본 요약 한 줄. `판본 2 · 릴스 1편 · 최대 60,000원`.
/// 형식 이름과 금액은 제안 상세와 같은 문구(`formatLabel`, `wonExact`)다. 오른쪽 `제안 보기` 알약 때문에 이 줄은 늘
/// 접히는데, 한글은 글자마다 줄이 갈려 `최` / `대 110,000원`처럼 보인다. 그래서 ` · `로 나눈 조각마다 한 덩어리로
/// 묶어 조각 사이에서만 접히게 한다.
String offerHeadSummary(OfferHead head) => [
  '판본 ${head.version}',
  '${formatLabel(head.format)} ${head.pieces}편',
  '최대 ${wonExact(head.maxCashBurden)}',
].map(_unbreakable).join(' · ');

/// 줄이 안에서 갈리지 않는 덩어리: 글자 사이에 낱말 잇기 문자(U+2060), 띄어쓰기는 줄바꿈 없는 공백(U+00A0).
/// 둘 다 화면에 보이지 않고 보통 글과 똑같이 그려진다.
String _unbreakable(String text) => text.runes
    .map((r) => r == 0x20 ? offerHeadNoBreakSpace : String.fromCharCode(r))
    .join(offerHeadWordJoiner);

/// [offerHeadSummary]가 덩어리를 묶는 데 쓰는 보이지 않는 문자들.
const offerHeadWordJoiner = '\u2060';
const offerHeadNoBreakSpace = '\u00A0';

/// 제안 단계 오퍼 방 머리의 차례 한 줄.
String offerHeadStatus(OfferHead head) =>
    head.myTurn ? ChatTexts.offerMyTurn : ChatTexts.offerWaiting;

/// 대화방 머리의 상태 한 줄. 가게 오퍼는 조건 판본이 없어 null이다.
///
/// `조건 버전 2 · 브랜드 확인 대기`처럼 조건을 주고받는 동안은 아직 확인하지 않은 쪽을 보이고,
/// 합의한 뒤에는 계약 진행, 그 뒤에는 협업 단계를 보인다.
String? statusLine(ConversationDetail detail) {
  if (detail.stage == ConversationStage.inquiry) {
    return '서로 관심 전 · 조건 문의 중';
  }
  if (detail.storeTerms != null && detail.terms == null) return null;
  return switch (detail.stage) {
    ConversationStage.halted => '운영팀 확인 중',
    ConversationStage.dropped => '협의가 끝났어요',
    ConversationStage.contracted ||
    ConversationStage.guided ||
    ConversationStage.reviewing ||
    ConversationStage.approved => '계약 체결 · 제작 중',
    // 게시 뒤 N일 동안은 돈이 아직 보관 중이라 끝난 것처럼 읽히지 않게 지갑과 같은 말을 쓴다(판단 C14).
    ConversationStage.published => '게시 확인 중',
    ConversationStage.settled => '협업 완료',
    ConversationStage.agreed =>
      detail.contractStatus == ContractProgress.awaitingBrand
          ? '크리에이터 동의함 · 브랜드 결제 대기'
          : _versionLine(detail.terms, '합의됨 · 계약 대기'),
    ConversationStage.matched || ConversationStage.negotiating => _versionLine(
      detail.terms,
      _waitingFor(detail.terms),
    ),
    ConversationStage.inquiry || ConversationStage.other => null,
  };
}

String? _versionLine(TermsVersion? terms, String? tail) =>
    terms == null || tail == null ? null : '조건 버전 ${terms.version} · $tail';

String? _waitingFor(TermsVersion? terms) {
  if (terms == null) return null;
  if (terms.brandConfirmed && !terms.creatorConfirmed) return '크리에이터 확인 대기';
  if (terms.creatorConfirmed && !terms.brandConfirmed) return '브랜드 확인 대기';
  return '양쪽 확인 대기';
}

/// 목록 줄의 마지막 메시지 자리 글. 상태가 먼저고, 열린 방은 마지막 메시지의 미리 보기다.
String rowMessage(ConversationSummary row) {
  switch (row.status) {
    case ConversationStatus.requested:
      // 내가 답해야 하는 요청은 첫 메시지를 보이고, 내가 보낸 요청은 수락을 기다린다고 알린다.
      return row.section == ConversationSection.request
          ? (row.lastMessage?.preview ?? ChatTexts.noMessages)
          : ChatTexts.waitingForAccept;
    case ConversationStatus.declined:
      return ChatTexts.notOpened;
    case ConversationStatus.closed:
      return ChatTexts.closed;
    case ConversationStatus.open:
      return row.lastMessage?.preview ?? ChatTexts.noMessages;
  }
}

/// 11의 `제작물` 칸. `릴스 1편`.
String requestDeliverable(CampaignTerms terms) => contentLine(terms.format);

/// 11의 `제작비` 칸. `30만 원`.
String requestFee(CampaignTerms terms) => won(terms.fee);

/// 11의 `촬영` 칸. 캔버스는 칸이 좁아 `11/16 이후`로 줄여 쓴다.
String requestShooting(CampaignTerms terms) =>
    '${terms.startFrom.month}/${terms.startFrom.day} 이후';

/// 신고 사유의 이름표.
String reportReasonLabel(ReportReason reason) => switch (reason) {
  ReportReason.spam => ChatTexts.reportSpam,
  ReportReason.abuse => ChatTexts.reportAbuse,
  ReportReason.fraud => ChatTexts.reportFraud,
  ReportReason.other => ChatTexts.reportOther,
};

/// 협의 그만두기 이유의 이름표.
String dropReasonLabel(DropReason reason) => switch (reason) {
  DropReason.schedule => ChatTexts.dropSchedule,
  DropReason.budget => ChatTexts.dropBudget,
  DropReason.direction => ChatTexts.dropDirection,
  DropReason.other => ChatTexts.dropOther,
};
