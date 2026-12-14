import '../../../core/time/kst.dart';
import '../../offer_terms/domain/offer_terms.dart' show OfferTerms;
import '../../offer_terms/presentation/offer_terms_text.dart';
import '../domain/chat_repository.dart' show ReportReason;
import '../domain/conversation.dart';

/// 대화 목록과 대화방의 고정 문구. 5번 계획 Task 9의 화면 문구 그대로다.
abstract final class ChatTexts {
  static const listTitle = '대화';

  /// 방이 닫혔을 때 줄의 마지막 메시지 자리.
  static const closed = '대화가 종료됐어요.';
  static const noMessages = '아직 메시지가 없어요.';

  static const emptyTitle = '아직 대화가 없어요.';
  // 방은 제안(오퍼)을 보내는 순간 열린다(서버 offers.service의 openOfferRoom). 서로 관심이나 수락은 방을 열지 않는다.
  // 광고주가 크리에이터에게 보내도, 크리에이터가 가게에 보내도 열려서 두 역할이 같은 문구를 쓴다.
  static const emptyDescription = '제안을 보내거나 받으면 대화가 열려요.';
  static const loadFailedTitle = '대화를 불러오지 못했어요';
  static const loadFailedDescription = '연결이 불안정해요. 잠시 뒤 다시 시도해 주세요.';
  static const mutedLabel = '알림 꺼짐';

  // D3 대화방(NChatThread / DarkNChatThread)
  static const back = '뒤로';
  static const manage = '대화 관리';
  static const composerHint = '메시지를 입력하세요';
  static const composerLabel = '메시지';
  static const sendLabel = '보내기';
  static const attachLabel = '콘텐츠 카드 보내기';
  static const attachMenuLabel = '보낼 카드';
  static const attachMyCard = '내 콘텐츠 카드';
  static const contentCard = '콘텐츠 카드';
  static const mute = '알림 끄기';
  static const unmute = '알림 켜기';
  static const block = '차단하기';
  static const report = '신고하기';
  static const menuClose = '닫기';
  static const emptyRoom = '첫 메시지를 보내 보세요.';
  static const tooLong = '1,000자까지 보낼 수 있어요.';
  static const sendFailed = '보내지 못했어요';
  static const resend = '다시 보내기';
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

  /// 캔버스 밖: 차단·신고가 연결이나 서버 문제로 실패했을 때(시트 안에 보인다).
  static const actionFailed = '처리하지 못했어요. 다시 시도해 주세요.';

  /// 한 번에 보낼 수 있는 글자 수(코드 포인트). 서버도 같은 값으로 거른다.
  static const messageMax = 1000;

  /// 캔버스 밖: 대화방을 읽지 못했을 때, 알림 끄기·콘텐츠 카드 보내기에 실패했을 때.
  static const threadLoadFailed = '대화방을 불러오지 못했어요';
  static const muteFailed = '알림 설정을 바꾸지 못했어요. 다시 시도해 주세요.';
  static const cardFailed = '콘텐츠 카드를 보내지 못했어요. 다시 시도해 주세요.';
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

/// 가게 오퍼 대화방 머리의 보상 줄. 수락된 판본의 보상 요약이다.
String storeHeaderLine(OfferTerms terms) =>
    rewardHeadline(terms.reward, terms.countUnit);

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

/// 목록 줄의 마지막 메시지 자리 글. 열린 방은 마지막 메시지의 미리 보기, 닫힌 방은 종료 안내다. 목록은 메시지 요청
/// 방(`requested`·`declined`)을 읽을 때 버리므로 그 둘은 오지 않는다. 오더라도 열리지 않은 방이라 종료 안내를 쓴다.
String rowMessage(ConversationSummary row) => switch (row.status) {
  ConversationStatus.open => row.lastMessage?.preview ?? ChatTexts.noMessages,
  ConversationStatus.closed ||
  ConversationStatus.requested ||
  ConversationStatus.declined => ChatTexts.closed,
};

/// 신고 사유의 이름표.
String reportReasonLabel(ReportReason reason) => switch (reason) {
  ReportReason.spam => ChatTexts.reportSpam,
  ReportReason.abuse => ChatTexts.reportAbuse,
  ReportReason.fraud => ChatTexts.reportFraud,
  ReportReason.other => ChatTexts.reportOther,
};
