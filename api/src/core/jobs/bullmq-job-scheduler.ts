import {
  BeforeApplicationShutdown,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { Queue, UnrecoverableError, Worker } from 'bullmq';
import type { ConnectionOptions } from 'bullmq';
import { Clock } from '../common/clock';
import type { ErrorReporter } from '../common/observability/error-reporter';
import { OperatorAlertPort } from '../integrations/operator-alert/operator-alert.port';
import { JobHandlerRegistry, NoJobHandlerError } from './job-handler-registry';
import type { JobName } from './job-names';
import { JobPayload, JobScheduler } from './job-scheduler';

export const JOB_QUEUE_NAME = 'cora-jobs';

const ATTEMPTS = 5;
// 운영자 알림 메일은 최대 3번 다시 시도한다(처음 한 번 + 다시 시도 3번 = 총 4번). 첫 시도가 실패했을 때 30초·60초·120초 뒤에 다시 한다.
export const OPERATOR_ALERT_RETRIES = 3;
const ATTEMPTS_BY_JOB: Partial<Record<JobName, number>> = {
  'operator-alert': 1 + OPERATOR_ALERT_RETRIES,
};
const attemptsOf = (name: JobName): number => ATTEMPTS_BY_JOB[name] ?? ATTEMPTS;
const BACKOFF_MS = 30_000;
const KEEP_FAILED_SECONDS = 30 * 24 * 60 * 60;
const CONNECT_TIMEOUT_MS = 10_000;

// BullMQ는 사용자 지정 작업 ID에 ':'를 허용하지 않는다(6.x에서 확인).
// 호출한 쪽은 'decline:' + id 같은 키를 그대로 쓰므로, ':'만 '%3A'로 바꾼다. '%'도 '%25'로 바꿔 서로 다른 키가 같은 ID가 되지 않는다.
export function toBullJobId(jobKey: string): string {
  return jobKey.replace(/%/g, '%25').replace(/:/g, '%3A');
}

// 단위 테스트가 Redis 없이 손으로 쓴 가짜를 끼울 수 있게 Queue에서 쓰는 부분만 좁혀 둔다.
export interface JobLike {
  data: { runAt?: string };
  getState(): Promise<string>;
  remove(): Promise<void>;
  promote(): Promise<void>;
}
export interface JobQueue {
  getJob(id: string): Promise<JobLike | undefined>;
  add(
    name: string,
    data: unknown,
    opts: Record<string, unknown>,
  ): Promise<unknown>;
  remove(id: string): Promise<number>;
  getDelayed(): Promise<JobLike[]>;
  // 같은 id로 다시 부르면 그 반복 작업을 덮어써 하나로 남는다.
  upsertJobScheduler(
    id: string,
    repeat: { pattern: string; tz: string },
    template: {
      name: string;
      data: unknown;
      opts: Record<string, unknown>;
    },
  ): Promise<unknown>;
}

export type BullMqJobSchedulerDeps = {
  queue: JobQueue;
  clock: Clock;
  registry: JobHandlerRegistry;
  // 시도를 다 쓰고 실패한 작업을 운영자에게 알린다(없으면 로그만 남긴다).
  operatorAlert?: OperatorAlertPort;
  // 운영자 알림 작업 자신이 재시도를 다 쓰고 실패했을 때 알릴 곳(오류 추적). 메일로는 알릴 수 없는 실패의 마지막 길이다.
  errorReporter?: ErrorReporter;
};

// 작업자가 실패를 알릴 때 보는 작업의 모습(Job에서 쓰는 부분만).
export interface FailedJobLike {
  name: string;
  attemptsMade: number;
  opts?: { attempts?: number };
  data?: { jobKey?: unknown };
}

export class BullMqJobScheduler
  extends JobScheduler
  implements
    OnApplicationBootstrap,
    BeforeApplicationShutdown,
    OnApplicationShutdown
{
  private readonly logger = new Logger(BullMqJobScheduler.name);
  private worker?: Worker;

  constructor(
    private readonly deps: BullMqJobSchedulerDeps,
    private readonly real?: {
      queue: Queue;
      connection: ConnectionOptions;
      queueName: string;
      // false면 작업을 올리기만 하고 꺼내 실행하지 않는다(운영 명령).
      worker: boolean;
    },
  ) {
    super();
  }

  static create(
    connection: ConnectionOptions,
    clock: Clock,
    registry: JobHandlerRegistry,
    operatorAlert?: OperatorAlertPort,
    options: {
      worker?: boolean;
      queueName?: string;
      errorReporter?: ErrorReporter;
    } = {},
  ): BullMqJobScheduler {
    const queueName = options.queueName ?? JOB_QUEUE_NAME;
    const queue = new Queue(queueName, { connection });
    queue.on('error', (e) => this.logError('큐', e));
    return new BullMqJobScheduler(
      {
        queue: queue,
        clock,
        registry,
        operatorAlert,
        errorReporter: options.errorReporter,
      },
      { queue, connection, queueName, worker: options.worker ?? true },
    );
  }

  private static logError(where: string, e: Error) {
    new Logger(BullMqJobScheduler.name).error(
      `작업 ${where} 오류: ${e.message}`,
    );
  }

  async schedule(
    name: JobName,
    payload: JobPayload,
    runAt: Date,
    jobKey: string,
  ): Promise<void> {
    const jobId = toBullJobId(jobKey);
    const existing = await this.deps.queue.getJob(jobId);
    if (existing) {
      // 같은 키가 이미 대기·실행 중이면 한 번만 등록된 것이다. 실패한 작업만 새로 올릴 수 있게 치운다.
      if ((await existing.getState()) !== 'failed') return;
      await existing.remove();
    }
    await this.deps.queue.add(
      name,
      { payload, runAt: runAt.toISOString(), jobKey },
      {
        jobId,
        // 지연은 Clock 기준으로 계산한다. 개발에서 시계를 앞당겨도 작업이 같이 앞당겨진다.
        delay: Math.max(0, runAt.getTime() - this.deps.clock.now().getTime()),
        attempts: attemptsOf(name),
        backoff: { type: 'exponential', delay: BACKOFF_MS },
        removeOnComplete: true,
        removeOnFail: { age: KEEP_FAILED_SECONDS },
      },
    );
  }

  async repeatDaily(
    name: JobName,
    options: { hourKst: number; jobKey: string },
  ): Promise<void> {
    const { hourKst, jobKey } = options;
    if (!Number.isInteger(hourKst) || hourKst < 0 || hourKst > 23) {
      throw new Error(`hourKst는 0~23의 정수여야 해요: ${hourKst}`);
    }
    // 서버를 다시 켤 때마다 불러도 같은 id의 반복 작업 하나가 갱신될 뿐이다(여러 서버가 같이 켜져도 마찬가지).
    // 한국 시간 기준 cron이라 서버 시계의 시간대와 무관하게 같은 시각에 돈다.
    await this.deps.queue.upsertJobScheduler(
      toBullJobId(jobKey),
      { pattern: `0 ${hourKst} * * *`, tz: 'Asia/Seoul' },
      {
        name,
        data: { payload: {}, jobKey },
        opts: {
          attempts: attemptsOf(name),
          backoff: { type: 'exponential', delay: BACKOFF_MS },
          removeOnComplete: true,
          removeOnFail: { age: KEEP_FAILED_SECONDS },
        },
      },
    );
  }

  async cancel(jobKey: string): Promise<void> {
    try {
      await this.deps.queue.remove(toBullJobId(jobKey));
    } catch (e) {
      // 지금 실행 중인 작업은 지울 수 없다. 그 작업은 끝나면서 스스로 사라진다.
      this.logger.warn(
        `작업을 지우지 못했어요: ${jobKey} (${(e as Error).message})`,
      );
    }
  }

  // 개발에서 시계를 앞당긴 뒤 서버를 다시 켜면, 이미 때가 된 지연 작업을 바로 실행하게 올린다.
  async promoteDue(): Promise<number> {
    const now = this.deps.clock.now().getTime();
    let promoted = 0;
    for (const job of await this.deps.queue.getDelayed()) {
      const runAt = job.data.runAt ? Date.parse(job.data.runAt) : NaN;
      if (!Number.isNaN(runAt) && runAt <= now) {
        // 그 사이 다른 작업자가 가져갔거나 이미 실행 중이면 promote가 실패한다. 앞당길 필요가 없어진 것이므로
        // 시작을 막지 않고 넘어간다.
        try {
          await job.promote();
          promoted += 1;
        } catch (e) {
          this.logger.warn(
            `앞당기지 못하고 넘어갔어요(이미 지연 상태가 아님): ${(e as Error).message}`,
          );
        }
      }
    }
    return promoted;
  }

  // 작업자가 실제로 작업을 실행하는 한 곳. 처리기가 없으면 다시 시도해도 소용없으므로 재시도하지 않는다.
  async process(job: {
    id?: string;
    name: string;
    data: { payload: JobPayload };
    attemptsMade?: number;
    opts?: { attempts?: number };
  }): Promise<void> {
    // attemptsMade는 이 실행 전에 실패한 횟수다. 다음 실패가 마지막이면 이 실행이 마지막 시도다.
    const finalAttempt =
      (job.attemptsMade ?? 0) + 1 >= (job.opts?.attempts ?? 1);
    try {
      await this.deps.registry.run(job.name as JobName, job.data.payload, {
        finalAttempt,
        jobId: job.id,
      });
    } catch (e) {
      if (e instanceof NoJobHandlerError) {
        throw new UnrecoverableError(e.message);
      }
      throw e;
    }
  }

  // 작업자가 작업의 실패를 알릴 때마다 부른다. 로그를 남기고, 더 이상 재시도하지 않는 실패(시도를 다 썼거나
  // 재시도해도 소용없는 오류)는 운영자에게 알린다: 어느 돈 작업이 어디서 죽었든 마지막 안전망이 된다.
  // 본문에는 작업 이름과 키만 넣는다(키에는 협업 id만 있고 개인정보는 없다).
  async handleFailure(
    job: FailedJobLike | undefined,
    error: Error,
  ): Promise<void> {
    const key = String(job?.data?.jobKey);
    this.logger.error(
      `작업 실패: ${job?.name ?? '?'} key=${key} ${error.message}`,
    );
    if (!job) return;
    const exhausted =
      job.attemptsMade >= (job.opts?.attempts ?? 1) ||
      error instanceof UnrecoverableError;
    // 알림 메일 작업 자신이 다 실패했을 때 또 알림 작업을 올리면 끝없이 이어진다. 메일이 안 나가는 상황에서 메일로 알릴 수도 없으니
    // 로그를 남기고, 재시도를 다 쓴 실패는 오류 추적(Sentry)으로 보낸다: 로그 알림 설정 전에도 알림이 사라진 것을 알 수 있게 한다.
    if (job.name === 'operator-alert') {
      if (exhausted) this.reportExhaustedAlertJob(job);
      return;
    }
    if (!exhausted || !this.deps.operatorAlert) return;
    try {
      await this.deps.operatorAlert.alert({
        subject: '작업이 재시도를 다 쓰고 실패했어요. 확인해 주세요.',
        body: `작업: ${job.name}\n키: ${key}`,
      });
    } catch (alertError) {
      this.logger.error(
        `운영자 알림을 보내지 못했어요: ${alertError instanceof Error ? alertError.name : 'unknown'}`,
      );
    }
  }

  // 본문(신고 내용 등)과 원래 오류 메시지(메일 서비스의 응답 조각이 섞일 수 있다)는 보내지 않고 작업 이름과 시도 횟수만 보낸다.
  // 잡으려는 것은 "알림이 사라졌다"는 사실뿐이고, 내용은 큐에 남은 실패 작업(30일 보관)에서 운영자가 본다.
  private reportExhaustedAlertJob(job: FailedJobLike): void {
    try {
      this.deps.errorReporter?.report(
        new Error(
          `운영자 알림 작업이 재시도를 다 쓰고 실패했어요: ${job.name} (${job.attemptsMade}/${job.opts?.attempts ?? 1}회)`,
        ),
        { method: 'JOB', path: job.name },
      );
    } catch {
      // 보고가 실패해도 작업자의 실패 처리는 그대로 끝나야 한다(이미 로그에는 남았다).
    }
  }

  // 모든 모듈의 onModuleInit(처리기 등록)이 끝난 뒤에 작업자를 시작해야 처리기 없는 작업이 먼저 실패하지 않는다.
  async onApplicationBootstrap(): Promise<void> {
    if (!this.real?.worker) return;
    const { queue, connection, queueName } = this.real;
    // autorun을 끄고 앞당기기가 끝난 뒤에 시작한다. 작업자가 먼저 돌면 때가 된 지연 작업을 스스로 가져가서
    // 앞당기기와 경쟁한다.
    const worker = new Worker(queueName, (job) => this.process(job as never), {
      connection,
      concurrency: 4,
      autorun: false,
    });
    worker.on('error', (e) => BullMqJobScheduler.logError('작업자', e));
    worker.on('failed', (job, e) => {
      void this.handleFailure(job as FailedJobLike | undefined, e);
    });
    this.worker = worker;
    await withTimeout(
      Promise.all([queue.waitUntilReady(), worker.waitUntilReady()]),
      CONNECT_TIMEOUT_MS,
      'Redis에 연결하지 못했어요. REDIS_URL과 Redis 실행 상태를 확인해 주세요.',
    );
    const promoted = await this.promoteDue();
    worker.run().catch((e: Error) => BullMqJobScheduler.logError('작업자', e));
    this.logger.log(
      `작업 큐와 작업자가 연결됐어요 (큐=${queueName}, 앞당겨 실행한 작업 ${promoted}건)`,
    );
  }

  // 종료 순서(Nest): beforeApplicationShutdown → HTTP 서버 정리(처리 중 요청 대기) → onApplicationShutdown.
  // 작업자는 맨 먼저 닫는다: 새 작업을 더 꺼내지 않고 진행 중인 작업은 끝날 때까지 기다린다(close가 기다린다).
  // 이때 DB는 아직 열려 있어야 송금·환급 작업이 마지막 반영까지 마친다.
  async beforeApplicationShutdown(): Promise<void> {
    await this.worker?.close();
  }

  // 큐는 HTTP 요청이 다 끝난 뒤에 닫는다: 처리 중이던 요청이 마지막으로 작업을 올릴 수 있어서다.
  async onApplicationShutdown(): Promise<void> {
    await this.real?.queue.close();
  }
}

function withTimeout<T>(p: Promise<T>, ms: number, message: string) {
  let timer: NodeJS.Timeout;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}
