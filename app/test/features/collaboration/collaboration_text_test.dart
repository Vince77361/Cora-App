import 'package:cora/core/count_unit.dart';
import 'package:cora/features/collaboration/domain/collaboration.dart';
import 'package:cora/features/collaboration/presentation/collaboration_text.dart';
import 'package:cora/core/browser/mail_launcher.dart';
import 'package:cora/features/collaboration/presentation/store_collaboration_text.dart';
import 'package:cora/features/offer_terms/domain/offer_terms.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fake_collaboration_repository.dart';

void main() {
  test('describes each step for a funded collaboration', () {
    final c = collaboration();

    expect(stepTitle(StepKey.accepted, CountUnit.view), '오퍼 수락');
    expect(stepTitle(StepKey.paid, CountUnit.view), '가게 결제 완료');
    expect(stepTitle(StepKey.visit, CountUnit.view), '방문하고 촬영하기');
    expect(stepTitle(StepKey.submit, CountUnit.view), '콘텐츠 올리고 링크 제출');
    expect(stepTitle(StepKey.settle, CountUnit.view), '7일간 조회수 집계 후 지급');
    expect(stepTitle(StepKey.settle, CountUnit.click), '7일간 클릭 수 집계 후 지급');

    expect(stepSubtitle(c, StepKey.accepted), '11월 10일');
    expect(stepSubtitle(c, StepKey.paid), 'Cora가 금액을 보관해요');
    expect(stepSubtitle(c, StepKey.visit), '식사권은 방문 때 보여주세요');
    expect(stepSubtitle(c, StepKey.submit), '11월 23일까지');
    expect(stepSubtitle(c, StepKey.settle), '최대 10만 원');
  });

  test('leaves out the voucher hint when there is no voucher', () {
    final c = collaboration(
      terms: const OfferTerms(
        format: ContentFormat.reels,
        reward: Reward(viewPay: ViewPay(ratePerThousand: 2000, cap: 100000)),
      ),
    );

    expect(stepSubtitle(c, StepKey.visit), isNull);
  });

  test(
    'adds the booking note under the visit step for a reservation store',
    () {
      const booking = '예약이 필요한 가게예요. 방문 전에 가게에 예약해 주세요.';
      // 식사권도 있으면 두 줄: 예약이 방문보다 먼저라 예약 안내가 위다.
      final withVoucher = collaboration(reservationRequired: true);
      expect(
        stepSubtitle(withVoucher, StepKey.visit),
        '$booking\n식사권은 방문 때 보여주세요',
      );

      final cashOnly = collaboration(
        reservationRequired: true,
        terms: const OfferTerms(
          format: ContentFormat.reels,
          reward: Reward(viewPay: ViewPay(ratePerThousand: 2000, cap: 100000)),
        ),
      );
      expect(stepSubtitle(cashOnly, StepKey.visit), booking);

      // 결제 전에도 방문 단계 아래에 미리 보인다.
      final awaiting = collaboration(
        reservationRequired: true,
        stage: CollaborationStage.awaitingPayment,
        now: StepKey.paid,
      );
      expect(stepSubtitle(awaiting, StepKey.visit), startsWith(booking));

      // 다른 단계 글은 그대로다.
      expect(stepSubtitle(withVoucher, StepKey.submit), '11월 23일까지');
      expect(stepSubtitle(collaboration(), StepKey.visit), '식사권은 방문 때 보여주세요');
    },
  );

  test('formats the held amount and the due date', () {
    expect(heldLabel(collaboration()), '100,000원');
    expect(
      heldLabel(
        collaboration(
          escrowAmount: 0,
          terms: const OfferTerms(
            format: ContentFormat.shorts,
            reward: Reward(voucher: Voucher(name: '빵 세트', value: 30000)),
          ),
        ),
      ),
      '빵 세트',
    );
    expect(dueLabel(DateTime.utc(2026, 11, 23, 3)), '11월 23일까지');
  });

  test('counts the days left while counting, never below one', () {
    final end = DateTime.utc(2026, 11, 18, 12);
    expect(daysLeft(end, DateTime.utc(2026, 11, 11, 12)), 7);
    expect(daysLeft(end, DateTime.utc(2026, 11, 11, 13)), 7);
    expect(daysLeft(end, DateTime.utc(2026, 11, 18, 11)), 1);
    expect(daysLeft(end, DateTime.utc(2026, 11, 20)), 1);
  });

  test('writes the inquiry mail subject with the first 8 characters', () {
    expect(
      inquirySubject('c0ffee11-aaaa-bbbb-cccc-000000000001'),
      '[Cora] 협업 c0ffee11 문의',
    );
  });

  test('reads the per-view cap from the terms before the store has paid', () {
    final awaiting = collaboration(stage: CollaborationStage.awaitingPayment);

    // 서버는 결제 전 보관액을 0으로 준다.
    expect(awaiting.escrowAmount, 0);
    expect(awaiting.hasPerView, isTrue);
    expect(awaiting.hasEscrow, isFalse);
    expect(heldLabel(awaiting), '100,000원');
    expect(stepSubtitle(awaiting, StepKey.settle), '최대 10만 원');
    expect(stepSubtitle(awaiting, StepKey.visit), '식사권은 방문 때 보여주세요');
  });

  test('has no cap line for a voucher-only collaboration', () {
    final voucherOnly = collaboration(
      terms: const OfferTerms(
        format: ContentFormat.shorts,
        reward: Reward(voucher: Voucher(name: '빵 세트', value: 30000)),
      ),
    );

    expect(voucherOnly.hasPerView, isFalse);
    expect(stepSubtitle(voucherOnly, StepKey.settle), isNull);
    expect(heldLabel(voucherOnly), '빵 세트');
  });

  test('counts calendar dates in Korea time whatever the phone zone is', () {
    // 11월 17일 16:00 UTC는 한국 시간으로 18일 01:00이다.
    expect(monthDay(DateTime.utc(2026, 11, 17, 16)), '11월 18일');
    expect(dueLabel(DateTime.utc(2026, 11, 18, 14, 59)), '11월 18일까지');
    expect(dueLabel(DateTime.utc(2026, 11, 18, 15)), '11월 19일까지');
    // 시간대가 붙은 값도 같은 순간이면 같은 날짜다.
    expect(monthDay(DateTime.parse('2026-11-18T10:00:00+09:00')), '11월 18일');
    expect(monthDay(DateTime.parse('2026-11-17T20:00:00-05:00')), '11월 18일');
  });

  test('rounds the days left up from the exact remaining time', () {
    final end = DateTime.utc(2026, 11, 18, 12);
    // 6일 40분 남음: 이전에는 시간으로 잘라 6일이 나왔다.
    expect(
      daysLeft(end, end.subtract(const Duration(days: 6, minutes: 40))),
      7,
    );
    expect(daysLeft(end, end.subtract(const Duration(days: 6))), 6);
    expect(daysLeft(end, end.subtract(const Duration(days: 6, minutes: 1))), 7);
    expect(daysLeft(end, end.subtract(const Duration(seconds: 30))), 1);
  });

  test('keeps the @ of the operator address in the mail link', () {
    final uri = mailtoUri(
      to: 'ops@cora.test',
      subject: inquirySubject('c0ffee11-aaaa-bbbb-cccc-000000000001'),
    );

    expect(uri.scheme, 'mailto');
    expect(uri.toString().startsWith('mailto:ops@cora.test?subject='), isTrue);
    expect(uri.toString(), isNot(contains('%40')));
    expect(uri.toString(), contains('%20'));
    expect(uri.toString(), isNot(contains('+')));
    expect(
      Uri.decodeComponent(uri.query.substring('subject='.length)),
      '[Cora] 협업 c0ffee11 문의',
    );
    // 받는 사람이 없으면 주소 없이 제목만 있다.
    expect(
      mailtoUri(subject: '제목').toString().startsWith('mailto:?subject='),
      isTrue,
    );
  });

  group('delivery confirmation', () {
    const voucherOnly = OfferTerms(
      format: ContentFormat.reels,
      reward: Reward(voucher: Voucher(name: '식사권', value: 40000, people: 2)),
    );
    final now = DateTime.utc(2026, 12, 1, 3);

    Collaboration counting({
      required Delivery? delivery,
      OfferTerms? terms,
      DateTime? countingEndsAt,
    }) => collaboration(
      stage: CollaborationStage.counting,
      now: StepKey.settle,
      terms: terms ?? voucherOnly,
      submittedUrl: 'https://www.instagram.com/reel/abc',
      countingEndsAt: countingEndsAt,
      delivery: delivery,
    );

    test(
      'says the creator is waiting for the owner with the auto confirm time',
      () {
        final c = counting(delivery: delivery());

        // 서버 알림과 같은 두 자리 시: 12월 3일 09시(한국).
        expect(
          stepSubtitle(c, StepKey.submit),
          '광고주 확인을 기다려요 · 12월 3일 09시 자동 확인',
        );
      },
    );

    test(
      'says the owner confirmed only when the commissioner did, and confirmed otherwise',
      () {
        Collaboration confirmedBy(DeliveryConfirmedBy by) => counting(
          delivery: delivery(
            status: DeliveryStatus.confirmed,
            confirmedAt: now,
            confirmedBy: by,
          ),
        );
        final byOwner = confirmedBy(DeliveryConfirmedBy.commissioner);

        expect(stepSubtitle(byOwner, StepKey.submit), '광고주가 확인했어요');
        // 자동 확인과 운영팀 확인은 사장님이 한 일이 아니라 같은 말이다(알림의 "납품이 확인됐어요"와 맞춤).
        expect(
          stepSubtitle(confirmedBy(DeliveryConfirmedBy.auto), StepKey.submit),
          '확인됐어요',
        );
        expect(
          stepSubtitle(
            confirmedBy(DeliveryConfirmedBy.operator),
            StepKey.submit,
          ),
          '확인됐어요',
        );
        // 사장님 쪽 진행 화면은 같은 사실을 사장님 말로 쓴다.
        expect(storeStepSubtitle(byOwner, StepKey.submit), '납품을 확인했어요');
      },
    );

    test('says the team is checking when the delivery is disputed', () {
      final c = withDelivery(
        counting(delivery: null),
        delivery(status: DeliveryStatus.disputed),
        stage: CollaborationStage.halted,
      );

      expect(stepSubtitle(c, StepKey.submit), '운영팀이 확인하고 있어요');
      expect(storeStepSubtitle(c, StepKey.submit), '운영팀이 확인하고 있어요');
    });

    test(
      'says the team is checking the count under the submit step when a pending delivery is halted for another reason',
      () {
        // 신고·운영 멈춤: 확인 행은 아직 대기인데 협업이 멈췄다. 탭 줄과 같은 말을 한다.
        final c = withDelivery(
          counting(delivery: null),
          delivery(),
          stage: CollaborationStage.halted,
        );

        expect(stepSubtitle(c, StepKey.submit), '집계를 확인하고 있어요');
        expect(activeRowSubtitle(c, now), '집계를 확인하고 있어요');
      },
    );

    test(
      'keeps the auto confirm time while a pending delivery is counting',
      () {
        final c = counting(delivery: delivery());

        expect(
          stepSubtitle(c, StepKey.submit),
          '광고주 확인을 기다려요 · 12월 3일 09시 자동 확인',
        );
      },
    );

    test('keeps the due date under the submit step without a delivery row', () {
      // 확인 행이 없는 협업(배포 전 제출, 스위치를 끄고 제출)은 지금 글 그대로다.
      final c = counting(delivery: null);

      expect(stepSubtitle(c, StepKey.submit), '11월 23일까지');
      expect(storeStepSubtitle(c, StepKey.submit), '11월 23일까지');
    });

    test(
      'says the team is checking in the tab row for a collaboration halted by a delivery dispute',
      () {
        final c = withDelivery(
          counting(delivery: null),
          delivery(status: DeliveryStatus.disputed),
          stage: CollaborationStage.halted,
        );

        expect(activeRowSubtitle(c, now), '운영팀이 확인하고 있어요');
      },
    );

    test(
      'keeps checking the count in the tab row for a collaboration halted for another reason',
      () {
        // 신고나 운영 멈춤: 확인 행이 없거나 대기·확인 상태다.
        for (final d in [
          null,
          delivery(),
          delivery(status: DeliveryStatus.confirmed),
        ]) {
          final c = withDelivery(
            counting(delivery: null),
            d,
            stage: CollaborationStage.halted,
          );

          expect(activeRowSubtitle(c, now), '집계를 확인하고 있어요');
        }
      },
    );

    test(
      'shows waiting for the owner instead of counting for a voucher only collaboration',
      () {
        final c = counting(delivery: delivery());

        expect(activeRowSubtitle(c, now), '광고주 확인을 기다려요');
      },
    );

    test(
      'keeps the day count for a collaboration with money while the delivery is pending',
      () {
        final c = counting(
          delivery: delivery(),
          terms: const OfferTerms(
            format: ContentFormat.reels,
            reward: Reward(viewPay: ViewPay(ratePerThousand: 2000, cap: 60000)),
          ),
          countingEndsAt: DateTime.utc(2026, 12, 8, 3),
        );

        expect(activeRowSubtitle(c, now), '집계 중 · 7일 남음');
      },
    );

    test(
      'keeps today text for a voucher only collaboration without a delivery row',
      () {
        // 확인 행이 생기기 전에 제출한 옛 협업: 집계 끝 시각이 없어 "집계 중".
        expect(activeRowSubtitle(counting(delivery: null), now), '집계 중');
      },
    );
  });

  group('active row views', () {
    final now = DateTime.utc(2026, 11, 11, 12);

    test('appends views to the active row subtitle when known', () {
      final c = collaboration(
        stage: CollaborationStage.counting,
        now: StepKey.settle,
        currentViews: 1234,
        countingEndsAt: DateTime.utc(2026, 11, 18, 12),
      );

      expect(activeRowSubtitle(c, now), '집계 중 · 7일 남음 · 조회수 1,234회');
    });

    test('leaves the row subtitle unchanged when views are unknown', () {
      final c = collaboration();

      expect(activeRowSubtitle(c, now), '방문하고 촬영해 주세요 · 11월 23일까지');
    });
  });

  test('writes the count of a blog click pay as clicks in the active row', () {
    final c = collaboration(
      terms: const OfferTerms(
        format: ContentFormat.blog,
        reward: Reward(viewPay: ViewPay(ratePerThousand: 200, cap: 60000)),
      ),
      stage: CollaborationStage.counting,
      now: StepKey.settle,
      currentViews: 1234,
      countingEndsAt: DateTime.utc(2026, 11, 18, 12),
    );
    expect(c.countUnit, CountUnit.click);
    expect(
      activeRowSubtitle(c, DateTime.utc(2026, 11, 11, 12)),
      '집계 중 · 7일 남음 · 1,234회 클릭',
    );
  });
}
