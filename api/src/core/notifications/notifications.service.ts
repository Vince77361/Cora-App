import {
  Inject,
  Injectable,
  Logger,
  Optional,
  OnApplicationShutdown,
} from '@nestjs/common';
import { NotificationSwitch, UserRole } from '@prisma/client';
import { Clock } from '../common/clock';
import { ErrorReporter } from '../common/observability/error-reporter';
import { ErrorReporterHolder } from '../common/observability/error-reporter-holder';
import { PushPort } from '../integrations/push/push.port';
import {
  NOTIFICATION_CATALOG,
  missingNotifyInputs,
  NotificationParams,
  NotificationTarget,
} from './notification-catalog';
import {
  NotificationSettingsRow,
  NotificationsRepository,
} from './notifications.repository';
import { isQuietAt } from './quiet-hours';

export interface NotifyInput {
  userId: string;
  role: UserRole;
  kind: keyof typeof NOTIFICATION_CATALOG;
  params?: NotificationParams;
  // 문구와 그림에 쓰는 상대. 이름과 사진 경로는 사본으로 저장한다.
  actor?: { userId: string; name: string; photoPath: string | null };
  target: NotificationTarget;
  // 작업 큐처럼 다시 실행될 수 있는 곳이 넘긴다. 같은 키의 두 번째 알림은 줄도 푸시도 만들지 않는다.
  // 주의: 줄(DB의 유일 제약)로 막으므로 알림함에 남는 종류(tab이 있는 종류)만 막힌다. 줄이 없는 종류
  // (5번 계획의 대화 메시지)는 키를 줘도 두 번째 푸시가 나가니, 그 종류는 호출하는 쪽이 중복을 막아야 한다.
  dedupeKey?: string;
  // 대화방별 "알림 끄기"(5번 계획). 켜져 있으면 푸시하지 않는다.
  roomMuted?: boolean;
}

// 문구에 필요한 값이 빠진 호출. 줄을 만들기 전에 던진다. 요청 경로는 잡아서 로그만 남기고(이름이 로그에 보이도록
// 클래스 이름을 따로 둔다), 작업 처리기는 그대로 올려 다시 시도되게 한다. 메시지에는 빠진 값의 이름만 담는다.
export class InvalidNotificationInput extends Error {
  constructor(kind: string, missing: string[]) {
    super(
      `알림에 필요한 값이 빠졌어요: kind=${kind} missing=${missing.join(', ')}`,
    );
    this.name = 'InvalidNotificationInput';
  }
}

// 백그라운드 푸시 실패를 오류 보고기에 알리는 오류. 원래 오류의 메시지·스택에는 기기 토큰이나 응답 내용이 있을 수 있어
// 그대로 넘기지 않고 알림 종류와 원래 오류의 이름만 담는다.
export class PushSendFailed extends Error {
  constructor(kind: string, cause: string) {
    super(`푸시를 보내지 못했어요: kind=${kind} cause=${cause}`);
    this.name = 'PushSendFailed';
  }
}

// 설정 행이 없는 사람의 기본값(E5의 처음 값).
export const DEFAULT_SETTINGS: NotificationSettingsRow = {
  mutualInterest: true,
  offers: true,
  messages: true,
  settlement: true,
  recommendations: false,
  quietHours: 'NIGHT',
};

// 다섯 스위치 가운데 켜진 수. 설정 화면의 요약과 알림 설정 응답이 같은 수를 쓰도록 여기 둔다
// (설정 서비스가 이 파일을 import하므로, 반대로 import하면 순환이 생긴다).
export function enabledCount(settings: NotificationSettingsRow): number {
  return [
    settings.mutualInterest,
    settings.offers,
    settings.messages,
    settings.settlement,
    settings.recommendations,
  ].filter(Boolean).length;
}

// 끌 수 없는 ESSENTIAL을 뺀 스위치가 설정의 어느 칸인지.
const SWITCH_FIELD: Record<
  Exclude<NotificationSwitch, 'ESSENTIAL'>,
  keyof Omit<NotificationSettingsRow, 'quietHours'>
> = {
  MUTUAL_INTEREST: 'mutualInterest',
  OFFERS: 'offers',
  MESSAGES: 'messages',
  SETTLEMENT: 'settlement',
  RECOMMENDATIONS: 'recommendations',
};

// 서버를 닫을 때 보내는 중인 푸시를 이만큼만 기다린다. 외부 서비스가 멈춰 있어도 종료를 붙잡지 않게 한다.
const SHUTDOWN_WAIT_MS = 3_000;

// 모든 알림이 지나는 하나의 길. 기능 모듈은 PushPort를 직접 부르지 않고 이것만 부른다.
// 트랜잭션이 끝난 뒤에 부른다: 알림이 실패해도 이미 저장된 변경은 유효해야 하기 때문이다.
@Injectable()
export class NotificationsService implements OnApplicationShutdown {
  private readonly logger = new Logger(NotificationsService.name);
  // 아직 끝나지 않은 푸시 전송. 서버가 닫힐 때와 테스트가 기다릴 수 있게 모아 둔다.
  private readonly pending = new Set<Promise<void>>();

  constructor(
    private readonly notifications: NotificationsRepository,
    private readonly push: PushPort,
    private readonly clock: Clock,
    // 시험은 손으로 쓴 가짜를 넣는다. 주지 않으면 보고 없이 로그만 남는다.
    @Optional()
    @Inject(ErrorReporterHolder)
    private readonly reporter: ErrorReporter | null = null,
  ) {}

  // 줄을 만드는 데 실패하면 던진다(작업 큐가 다시 시도하고, 중복 방지 키가 두 번째 줄을 막는다).
  // 줄을 만든 뒤의 푸시 단계는 던지지 않는다: 설정 읽기 실패와 전송 실패는 개인정보 없이 로그만 남기고,
  // 전송은 기다리지 않고 돌아온다(sendDetached).
  async notify(input: NotifyInput): Promise<void> {
    const entry = NOTIFICATION_CATALOG[input.kind];
    const params = input.params ?? {};
    // 줄을 쓰기 전에 거른다: 틀린 문구("0원")가 한 번 저장되면 다시 시도해도 같은 키가 막아 고칠 수 없다.
    const missing = missingNotifyInputs(
      input.kind,
      params,
      input.actor ?? null,
    );
    if (missing.length > 0)
      throw new InvalidNotificationInput(input.kind, missing);

    let notificationId: string | null = null;
    if (entry.tab) {
      const created = await this.notifications.create({
        userId: input.userId,
        role: input.role,
        kind: input.kind,
        tab: entry.tab,
        params,
        actorUserId: input.actor?.userId ?? null,
        actorName: input.actor?.name ?? null,
        actorPhotoPath: input.actor?.photoPath ?? null,
        targetKind: input.target.kind,
        targetId: input.target.id,
        dedupeKey: input.dedupeKey ?? null,
        // DB 기본값(now())이 아니라 Clock의 시각이다: E3의 시각 표시, 90일 창, 개발용 시계 이동이 같은 시계를 본다(R24).
        createdAt: this.clock.now(),
      });
      // 이미 같은 키의 알림이 있다: 줄도 푸시도 만들지 않는다.
      if (!created) return;
      notificationId = created.id;
    }

    try {
      if (input.roomMuted) return;
      const settings =
        (await this.notifications.findSettings(input.userId)) ??
        DEFAULT_SETTINGS;
      if (!this.switchIsOn(entry.switch, settings)) return;
      // 방해 금지 시간에는 끌 수 없는 알림도 알림함에만 남긴다.
      if (isQuietAt(this.clock.now(), settings.quietHours)) return;
      // 전송은 기다리지 않는다: 외부 푸시 서비스(FCM)가 느리면 요청이 수십 초 붙잡히고, 이미 저장된 변경을 사용자가
      // 시간 초과로 보고 다시 시도하면 CONFLICT가 난다. 실패하면 기존대로 개인정보 없이 로그만 남는다.
      this.sendDetached(input, entry, params, notificationId);
    } catch (error) {
      // 이름과 내용에는 개인정보가 들어갈 수 있어 종류와 오류 이름만 남긴다.
      this.logger.warn(
        `푸시를 보내지 못했어요: kind=${input.kind} ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
  }

  // 푸시를 요청 경로 밖에서 보낸다. send 호출은 바로 시작하고(그 안의 기기 조회·토큰 발급·발송이 요청을 붙잡지 않는다)
  // 실패는 여기서 삼킨다. 재시도와 등록이 풀린 기기 정리는 어댑터가 그대로 맡는다.
  private sendDetached(
    input: NotifyInput,
    entry: (typeof NOTIFICATION_CATALOG)[keyof typeof NOTIFICATION_CATALOG],
    params: NotificationParams,
    notificationId: string | null,
  ): void {
    let started: Promise<void>;
    try {
      started = this.push.send({
        userId: input.userId,
        title: entry.pushTitle?.(input.actor?.name ?? null) ?? '',
        body: entry.render({
          actorName: input.actor?.name ?? null,
          params,
        }),
        data: {
          notificationId,
          targetKind: input.target.kind,
          targetId: input.target.id,
          role: input.role,
        },
      });
    } catch (error) {
      // 동기로 던지는 구현이 있어도 알림 호출이 실패하지 않게 한다.
      started = Promise.reject(error instanceof Error ? error : new Error());
    }
    const run: Promise<void> = started
      .catch((error: unknown) => {
        // 이름과 내용에는 개인정보가 들어갈 수 있어 종류와 오류 이름만 남긴다.
        const errorName = error instanceof Error ? error.name : 'unknown';
        this.logger.warn(
          `푸시를 보내지 못했어요: kind=${input.kind} ${errorName}`,
        );
        // 로그만으로는 FCM 인증이 깨져 모든 푸시가 실패해도 아무도 모른다. 종류와 오류 이름만 보내고 문구·이름은 싣지 않는다.
        this.reporter?.report(new PushSendFailed(input.kind, errorName), {});
      })
      .finally(() => {
        this.pending.delete(run);
      });
    this.pending.add(run);
  }

  // 보내는 중인 푸시가 모두 끝날 때까지 기다린다(서버 종료와 테스트용).
  async flush(): Promise<void> {
    while (this.pending.size > 0) {
      await Promise.allSettled([...this.pending]);
    }
  }

  // 서버를 닫을 때 보내는 중인 푸시를 잠깐 기다린다. onModuleDestroy가 아니라 이 훅인 이유: 종료 순서가
  // 작업자 닫기(진행 중 작업이 푸시를 만든다, beforeApplicationShutdown) → HTTP 서버 정리(처리 중 요청이 푸시를 만든다) → 여기이고,
  // 전역 모듈인 PrismaModule은 맨 뒤라 기기 조회용 DB가 아직 열려 있다. 순서는 notifications.shutdown.spec.ts가 고정한다.
  async onApplicationShutdown(): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    const limit = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, SHUTDOWN_WAIT_MS);
    });
    try {
      await Promise.race([this.flush(), limit]);
    } finally {
      clearTimeout(timer);
    }
  }

  // 계정·설정 요약이 "알림 n개 켜짐"을 보일 때 쓴다. 행이 없으면 처음 값으로 세고 행을 만들지 않는다.
  async enabledSwitchCount(userId: string): Promise<number> {
    return enabledCount(
      (await this.notifications.findSettings(userId)) ?? DEFAULT_SETTINGS,
    );
  }

  private switchIsOn(
    kind: NotificationSwitch,
    settings: NotificationSettingsRow,
  ): boolean {
    if (kind === 'ESSENTIAL') return true;
    return settings[SWITCH_FIELD[kind]];
  }
}
