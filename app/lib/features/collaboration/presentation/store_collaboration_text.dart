import '../../../core/time/kst.dart';
import '../../offer_terms/presentation/offer_terms_text.dart';
import '../domain/collaboration.dart';
import 'collaboration_text.dart';

// 사장님 진행 화면의 문구. 크리에이터 화면(A7)과 같은 단계를 사장님 쪽 말로 쓴다.

/// 단계 이름.
String storeStepTitle(StepKey key) => switch (key) {
  StepKey.accepted => '오퍼 수락됨',
  StepKey.paid => '결제 완료',
  StepKey.visit => '크리에이터 방문·촬영',
  StepKey.submit => '콘텐츠 게시',
  StepKey.settle => '7일 집계 후 정산',
};

/// 조회수당 지급이 있는 조건인가. 돈이 지금 보관 중인지와는 다르다(결제 전에는 보관액이 0이다).
bool hasPerViewReward(Collaboration c) => c.offerTerms.reward.viewPay != null;

/// 단계 아래 작은 글씨. A7에서 크리에이터에게 하는 말(식사권은 방문 때 보여주세요 등)은 빼고
/// 날짜·기한·상한 같은 값만 남긴다. 상한은 조건(`perViewCap`)에서 읽는다.
String? storeStepSubtitle(Collaboration c, StepKey key) {
  switch (key) {
    case StepKey.accepted:
      final at = c.step(StepKey.accepted)?.at;
      return at == null ? null : monthDay(at);
    case StepKey.submit:
      // 확인 대기 중에는 기한 글을 그대로 둔다: 할 일은 아래 확인 상자가 말한다.
      return switch (c.delivery?.status) {
        DeliveryStatus.confirmed => '납품을 확인했어요',
        DeliveryStatus.disputed => teamCheckingText,
        _ => c.submitDueAt == null ? null : dueLabel(c.submitDueAt!),
      };
    case StepKey.settle:
      final viewPay = c.offerTerms.reward.viewPay;
      return viewPay == null ? null : '최대 ${won(viewPay.cap)}';
    case StepKey.paid:
    case StepKey.visit:
      return null;
  }
}

const linkFailedMessage = '링크를 열지 못했어요.';

// 납품 확인 상자와 `문제가 있어요` 시트(설계 4.6). 시트 제목과 설명 칸 이름은 설계에 따로 없어서 단추와 같은
// 말·설계의 말("설명")을 쓴다.

const deliveryBoxTitle = '올라온 콘텐츠를 확인해 주세요';
const deliveryDispute = '문제가 있어요';
const deliveryConfirm = '납품 확인';

/// 확인 상자의 안내. 시각은 서버 알림과 같은 두 자리 시다.
String deliveryBoxNote(DateTime confirmDueAt) =>
    '${kstMonthDayHour(confirmDueAt)}까지 확인하지 않으면 자동으로 확인돼요. 확인해야 크리에이터에게 지급돼요.';

const deliverySheetTitle = deliveryDispute;
const deliverySheetNote = '협업이 잠시 멈추고 운영팀이 양쪽에 연락드려요.';
const deliveryDetailLabel = '설명 (선택)';
const deliveryDetailMax = 200;
const deliverySend = '운영팀에 알리기';

String deliveryReasonLabel(DeliveryDisputeReason reason) => switch (reason) {
  DeliveryDisputeReason.linkBroken => '링크가 열리지 않아요',
  DeliveryDisputeReason.notAsAgreed => '약속한 콘텐츠가 아니에요',
  DeliveryDisputeReason.postRemoved => '게시물이 내려갔어요',
  DeliveryDisputeReason.other => '기타',
};
