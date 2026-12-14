import '../../../core/count_unit.dart';
import '../../../core/text/count_and_date_labels.dart';
import '../../../core/time/kst.dart';
import '../../offer_terms/domain/offer_terms.dart';
import '../../offer_terms/presentation/offer_terms_text.dart';
import '../domain/collaboration.dart';
import '../domain/collaboration_repository.dart';

// A7과 진행 중 탭이 같은 문구를 쓰도록 모은 순수 함수들. 날짜는 한국 시간(KST)으로 센다.

/// 진행 단계의 제목. 마지막 단계는 세는 단위를 따른다(`7일간 조회수 집계 후 지급` / `7일간 클릭 수 집계 후 지급`).
String stepTitle(StepKey key, CountUnit unit) => switch (key) {
  StepKey.accepted => '오퍼 수락',
  StepKey.paid => '가게 결제 완료',
  StepKey.visit => '방문하고 촬영하기',
  StepKey.submit => '콘텐츠 올리고 링크 제출',
  StepKey.settle => switch (unit) {
    CountUnit.view => '7일간 조회수 집계 후 지급',
    CountUnit.click => '7일간 클릭 수 집계 후 지급',
  },
};

/// 단계 아래 작은 글씨. 없으면 null이라 줄을 그리지 않는다.
String? stepSubtitle(Collaboration c, StepKey key) => switch (key) {
  StepKey.accepted => _monthDay(c.step(StepKey.accepted)?.at),
  StepKey.paid => 'Cora가 금액을 보관해요',
  StepKey.visit => _visitSubtitle(c),
  // 링크를 낸 뒤에는 납품 확인 상태가 기한 글을 대신한다. 확인 행이 없는 협업은 지금 글 그대로다.
  StepKey.submit =>
    c.delivery != null
        ? _submitDeliveryLabel(c, c.delivery!)
        : (c.submitDueAt == null ? null : dueLabel(c.submitDueAt!)),
  // 상한은 조건에서 읽는다: 결제 전에는 보관액이 0이다.
  StepKey.settle =>
    c.hasPerView ? '최대 ${won(c.offerTerms.reward.viewPay!.cap)}' : null,
};

/// 예약이 필요한 가게의 방문 전 안내(R17). D2 가게 상세에도 같은 말이 있다.
const reservationNoticeText = '예약이 필요한 가게예요. 방문 전에 가게에 예약해 주세요.';

/// `방문하고 촬영하기` 아래 글. 예약이 방문보다 먼저라 예약 안내가 위, 식사권 안내(캔버스 문구, 식사권이 있는
/// 협업만)가 아래다. 둘 다 없으면 null이다.
String? _visitSubtitle(Collaboration c) {
  final lines = [
    if (c.reservationRequired) reservationNoticeText,
    if (c.hasVoucher) '식사권은 방문 때 보여주세요',
  ];
  return lines.isEmpty ? null : lines.join('\n');
}

/// 크리에이터가 광고주 확인을 기다린다(탭 줄 설명과 아래 큰 단추가 쓴다).
/// 크리에이터에게 상대는 "광고주"다(설계 6.3.4).
const waitingOwnerConfirmText = '광고주 확인을 기다려요';

/// 납품 이의로 운영팀이 협업을 확인한다(제출 단계 아래, 탭 줄, 아래 큰 단추가 같은 말을 한다. 설계 R22).
const teamCheckingText = '운영팀이 확인하고 있어요';

/// 집계가 끝나 자료를 확인하는 중이거나, 신고·운영으로 멈춘 협업이 확인을 기다린다(탭 줄, 제출 단계 아래,
/// 아래 큰 단추가 같은 말을 한다).
const checkingCountText = '집계를 확인하고 있어요';

/// A7 제출 단계 아래의 납품 확인 글. 자동 확인 시각은 서버 알림과 같은 두 자리 시로 쓴다.
/// 광고주가 직접 확인했을 때만 "광고주가 확인했어요"다. 자동 확인과 운영팀 확인은 서버 알림의
/// "납품이 확인됐어요"와 같게 "확인됐어요"다.
String deliveryStateLabel(Delivery d) => switch (d.status) {
  DeliveryStatus.pending =>
    '$waitingOwnerConfirmText · ${kstMonthDayHour(d.confirmDueAt)} 자동 확인',
  DeliveryStatus.confirmed =>
    d.confirmedBy == DeliveryConfirmedBy.commissioner ? '광고주가 확인했어요' : '확인됐어요',
  DeliveryStatus.disputed => teamCheckingText,
};

/// 확인 대기인데 협업이 멈춘 경우(납품 이의가 아닌 신고·운영 멈춤)는 광고주를 기다리는 게 아니라 운영이
/// 집계를 보는 중이라, 탭 줄(`activeRowSubtitle`)과 같은 말을 한다. 이의로 멈춘 경우는 그대로 운영팀 문구다.
String _submitDeliveryLabel(Collaboration c, Delivery d) {
  if (d.status == DeliveryStatus.pending &&
      c.stage == CollaborationStage.halted) {
    return checkingCountText;
  }
  return deliveryStateLabel(d);
}

/// 보관 상자의 큰 글씨. 돈이 보관 중이면 그 보관액 그대로, 결제 전이면 최대 현금 부담(고정 현금 + 조회수
/// 수당 상한), 현금이 없는 식사권만이면 식사권 이름이다.
String heldLabel(Collaboration c) {
  if (c.hasEscrow) return wonExact(c.escrowAmount);
  final burden = c.offerTerms.reward.maxCashBurden;
  if (burden > 0) return wonExact(burden);
  return c.offerTerms.reward.voucher?.name ?? '';
}

/// 보관 상자 아래 한 줄. `+ 식사권 40,000원 · 2인 (방문 때 사용)`.
String heldVoucherNote(Voucher voucher) =>
    '+ ${benefitLine(voucher)} (방문 때 사용)';

/// `11월 23일까지`.
String dueLabel(DateTime due) => '${_md(due)}까지';

/// `11월 18일`. 없으면 null.
String? _monthDay(DateTime? at) => at == null ? null : _md(at);

String _md(DateTime at) => kstMonthDay(at);

String monthDay(DateTime at) => _md(at);

/// 집계가 끝날 때까지 남은 날. 올림해서 세고, 끝났거나 곧 끝나도 1 밑으로 내려가지 않는다.
int daysLeft(DateTime end, DateTime now) {
  final left = end.difference(now);
  if (left <= Duration.zero) return 1;
  return (left.inMicroseconds / Duration.microsecondsPerDay).ceil();
}

/// `문의하기` 메일 제목.
String inquirySubject(String collaborationId) {
  final short = collaborationId.length <= 8
      ? collaborationId
      : collaborationId.substring(0, 8);
  return '[Cora] 협업 $short 문의';
}

/// 진행 중 탭 줄의 설명: `결제를 기다리고 있어요` / `방문하고 촬영해 주세요 · 11월 23일까지` /
/// `집계 중 · 7일 남음`. 그 밖의 단계는 지금 하는 단계 이름을 보인다. 서버가 조회수를 알려 주면(게시물을
/// 올린 뒤) 끝에 ` · 조회수 1,234회`를 붙인다. [제안] 캔버스에 없는 꼬리라 새로 썼다.
String activeRowSubtitle(Collaboration c, DateTime now) {
  final stage = _activeRowStage(c, now);
  final views = c.currentViews;
  if (views == null) return stage;
  return c.countUnit == CountUnit.click
      ? '$stage · ${countLabel(views, CountUnit.click)}'
      : '$stage · 조회수 ${withCommas(views)}회';
}

String _activeRowStage(Collaboration c, DateTime now) {
  switch (c.stage) {
    case CollaborationStage.awaitingPayment:
      return '결제를 기다리고 있어요';
    case CollaborationStage.funded:
      final due = c.submitDueAt;
      return due == null ? '방문하고 촬영해 주세요' : '방문하고 촬영해 주세요 · ${dueLabel(due)}';
    case CollaborationStage.counting:
      // 집계가 끝나고 자료 확인을 기다리는 중이다(단계는 그대로 집계 중). "N일 남음"이 아니다.
      if (c.awaitsReportConfirmation) return checkingCountText;
      // 제공 혜택만 협업은 집계가 없어 끝나는 시각도 없다. 광고주 확인이 곧 끝이다.
      if (c.awaitsDeliveryConfirmation && _isVoucherOnly(c)) {
        return waitingOwnerConfirmText;
      }
      final end = c.countingEndsAt;
      return end == null ? '집계 중' : '집계 중 · ${daysLeft(end, now)}일 남음';
    case CollaborationStage.halted:
      // 납품 이의로 멈춘 것은 집계와 무관하다. 다른 사유의 멈춤은 지금 글 그대로다.
      return c.deliveryDisputed ? teamCheckingText : checkingCountText;
    case CollaborationStage.settled:
      return '정산이 끝났어요';
    case CollaborationStage.refunded:
    case CollaborationStage.cancelled:
    case CollaborationStage.contracted:
    case CollaborationStage.guided:
    case CollaborationStage.reviewing:
    case CollaborationStage.approved:
    case CollaborationStage.published:
    case CollaborationStage.other:
      return '끝난 협업이에요';
  }
}

/// 돈 없이 제공 혜택만 있는 협업이다(고정 현금도 조회수 수당도 없다).
bool _isVoucherOnly(Collaboration c) =>
    c.terms != null && c.terms!.reward.maxCashBurden == 0;

/// 캔버스에 없는 오류 문구. 서버가 문구를 보내면 그것을 쓰고, 없으면 이것을 쓴다.
const loadFailedMessage = '협업을 불러오지 못했어요.';
const actionFailedMessage = '처리하지 못했어요. 다시 시도해 주세요.';
const submitFailedMessage = '제출하지 못했어요. 다시 시도해 주세요.';
const mailFailedMessage = '메일 앱을 열지 못했어요.';

/// 서버가 보낸 문구가 있으면 그것을, 없으면 [fallback]을 쓴다.
String failureText(Object error, String fallback) {
  final message = switch (error) {
    final CollaborationFailure f => f.message,
    _ => null,
  };
  return (message == null || message.trim().isEmpty) ? fallback : message;
}
