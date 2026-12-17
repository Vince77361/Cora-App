import { LedgerAccount } from '@prisma/client';
import { countUnitOfTerms } from '../../core/common/count-unit';
import { viewsPurgedOf } from '../../core/common/views-purged';
import type { CollaborationSnapshot } from './ops.repository';

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

// 한국 시간 "2026-11-12 10:00" 모양. 시각을 읽기만 하는 표시 도우미다(현재 시각을 읽지 않는다).
export function kst(date: Date | null): string {
  if (!date) return '-';
  return `${new Date(date.getTime() + KST_OFFSET_MS)
    .toISOString()
    .slice(0, 16)
    .replace('T', ' ')} KST`;
}

const won = (n: number): string => n.toLocaleString('en-US');

const ACCOUNT_ORDER: LedgerAccount[] = [
  'PG_IN',
  'ESCROW',
  'CREATOR_PAYABLE',
  'STORE_REFUND',
  'FEE_REVENUE',
];

// show의 출력. 계좌번호와 예금주는 읽지도 않는다. 협업 조건(terms)과 제출 주소도 싣지 않는다.
export function formatSnapshot(
  snapshot: CollaborationSnapshot,
  balances: Record<LedgerAccount, number>,
  fundingPaymentId: string | null,
  // 숫자를 지웠는지 가르는 지금 시각. 이 파일은 시각을 읽지 않으므로 호출한 쪽이 준다.
  now: Date,
): string[] {
  const { collaboration: c } = snapshot;
  const unit = countUnitOfTerms(c.terms);
  const lines = [
    `협업 ${c.id}`,
    `  종류 ${c.kind} / 정산 방식 ${c.settlementMethod}`,
    `  단계 ${c.stage}`,
    `  멈추기 전 단계 ${c.stageBeforeHalt ?? '-'} / 멈춘 사유 ${c.haltedReason ?? '-'}`,
    `  보관 시작 ${kst(c.fundedAt)} / 제출 기한 ${kst(c.submitDueAt)} / 제출 ${kst(c.submittedAt)}`,
    `  세는 단위: ${unit === 'CLICK' ? '클릭' : '조회수'}`,
    ...sourceLines(snapshot, unit === 'CLICK'),
    // 납품 확인(설계 4.4): 행이 없으면(브랜드 계약, 배포 전 협업, 스위치를 끈 협업) 없음이다.
    snapshot.delivery
      ? `  납품 확인: ${snapshot.delivery.status} / 기한 ${kst(snapshot.delivery.confirmDueAt)} / ${snapshot.delivery.confirmedBy ?? '-'}`
      : '  납품 확인: 없음',
    '',
    '장부 잔액 (들어온 합 - 나간 합)',
    ...ACCOUNT_ORDER.map((a) => `  ${a.padEnd(16)} ${won(balances[a])}원`),
    '',
    `결제 ${snapshot.payments.length}건`,
    ...snapshot.payments.map(
      (p) =>
        `  ${p.id} ${p.status} 에스크로 ${won(p.amountEscrow)}원 + 수수료 ${won(p.amountFee)}원${
          p.id === fundingPaymentId ? ' [보관을 시작시킨 결제]' : ''
        }`,
    ),
    `지급 ${snapshot.payouts.length}건`,
    ...snapshot.payouts.map(
      (p) =>
        `  ${p.id} ${p.status} ${won(p.amount)}원 지급일 ${kst(p.scheduledFor)}`,
    ),
    `환급 ${snapshot.refunds.length}건`,
    ...snapshot.refunds.map((r) => `  ${r.id} ${r.status} ${won(r.amount)}원`),
    snapshot.settlement
      ? `정산 조회수 ${snapshot.settlement.finalViews ?? '-'} / 지급 ${won(snapshot.settlement.payoutAmount)}원 / 환급 ${won(snapshot.settlement.refundAmount)}원 / ${snapshot.settlement.status} (${snapshot.settlement.settledAt ? kst(snapshot.settlement.settledAt) : '확정 전'})`
      : '정산 없음',
    ...(snapshot.settlement
      ? [
          `  자료 출처 ${snapshot.settlement.evidenceSource} / 확인한 쪽 ${snapshot.settlement.confirmedBy ?? '-'} / 자동 확인 ${snapshot.settlement.status === 'UNCONFIRMED' ? kst(snapshot.settlement.confirmDueAt) : '-'}`,
        ]
      : []),
    // 정산 확정 30일 뒤 정리가 쇼츠 숫자를 비웠다(돈은 그대로다). 비어 있는 이유를 한 줄로 밝혀 읽지 못한 것과 구별한다.
    ...(viewsPurgedOf(c, snapshot.settlement, now)
      ? ['  보관 기간이 지나 숫자를 지웠어요(지급액·환급액은 그대로예요)']
      : []),
    `조회수 캡처 ${snapshot.evidences.length}건`,
    // 캡처 파일의 경로나 주소는 싣지 않는다(비공개 파일이라 서버가 당사자에게만 서명해서 준다).
    ...snapshot.evidences.map(
      (e) =>
        `  조회수 ${e.statedViews} / 제출 ${kst(e.createdAt)} / ${e.confirmedAt ? `운영자 확인 ${kst(e.confirmedAt)} ${e.confirmedBy ?? ''}`.trim() : '운영자 확인 전'}`,
    ),
    `이의 ${snapshot.disputes.length}건`,
    ...snapshot.disputes.map(
      (d) =>
        `  ${kst(d.createdAt)} 사유: ${d.reason} / ${d.resolvedAt ? `처리 ${kst(d.resolvedAt)} ${d.resolution ?? ''}${d.resolvedViews === null ? '' : ` (조회수 ${d.resolvedViews})`}` : '처리 전'}`,
    ),
    `운영 기록 최근 ${snapshot.audits.length}건`,
    ...snapshot.audits.map(
      (a) => `  ${kst(a.createdAt)} ${a.command} ${a.operator}: ${a.reason}`,
    ),
  ];
  return lines;
}

// 조회수를 어디서 얻는지에 대한 줄. 블로그는 추적 링크(코드는 앞 4자만), 쇼츠는 묶인 유튜브 채널이다.
// 링크 코드 전체는 링크를 아는 누구나 클릭을 올릴 수 있는 값이라 운영 화면에도 싣지 않는다.
function sourceLines(snapshot: CollaborationSnapshot, blog: boolean): string[] {
  const { collaboration: c } = snapshot;
  if (blog) {
    const link = snapshot.trackingLink;
    if (!link) return ['  추적 링크: 없음'];
    const found =
      c.trackingLinkFound === null
        ? // 네이버 블로그는 RSS 본문이 잘려 링크가 안 보여 영영 확인되지 않는다. 그 밖에는 아직 확인 전이다.
          c.platform === 'NAVER_BLOG'
          ? '네이버 RSS로는 확인 불가'
          : '글에서 링크 확인 전'
        : c.trackingLinkFound
          ? '글에서 링크 찾음'
          : '글에서 링크 못 찾음';
    return [
      `  추적 링크 ${link.code.slice(0, 4)}… / 누적 클릭 ${link.latestSnapshotClicks ?? link.clicks} / ${found}`,
    ];
  }
  if (c.platform === 'YOUTUBE') {
    return [
      snapshot.youtubeChannelId
        ? `  현재 묶인 유튜브 채널 ${snapshot.youtubeChannelId}`
        : '  현재 묶인 유튜브 채널 없음',
    ];
  }
  return [];
}
