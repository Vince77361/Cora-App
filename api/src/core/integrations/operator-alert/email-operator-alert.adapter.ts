import { Logger } from '@nestjs/common';
import { ExternalServiceError } from '../http/external-service-error';
import { forService, type HttpFetch } from '../http/http-fetch';
import { readJson } from '../http/read-json';
import { OperatorAlertPort } from './operator-alert.port';
import { sanitizeAlertBody, sanitizeAlertSubject } from './sanitize-alert-body';

const SERVICE = 'operator-alert';
// 사양과 확인한 출처는 docs/integrations/resend.md.
const SEND_URL = 'https://api.resend.com/emails';

const isSendResponse = (v: unknown): v is { id: string } =>
  typeof v === 'object' &&
  v !== null &&
  typeof (v as { id?: unknown }).id === 'string' &&
  (v as { id: string }).id !== '';

// 운영자 알림을 메일로 보낸다(Resend HTTP API, SDK 없음). 이 클래스는 한 번 보내 보고 실패하면 던지기만 한다:
// 재시도는 작업 큐(operator-alert 작업)가 맡고, 호출하는 쪽이 메일 서비스 장애로 실패하지 않게 하는 것도 큐 쪽이다.
// 로그와 오류에는 제목·본문·받는 주소·응답 본문을 싣지 않는다(ExternalServiceError는 서비스 이름·종류·상태만 가진다).
export class EmailOperatorAlertAdapter extends OperatorAlertPort {
  private readonly logger = new Logger(EmailOperatorAlertAdapter.name);
  private readonly http: HttpFetch;
  private readonly apiKey: string;
  private readonly from: string;
  private readonly to: string[];

  constructor(options: {
    apiKey: string;
    from: string;
    // 쉼표로 여러 주소를 줄 수 있다(Resend는 한 번에 50개까지).
    to: string;
    http: HttpFetch;
  }) {
    super();
    this.apiKey = options.apiKey;
    this.from = options.from;
    this.to = options.to
      .split(',')
      .map((address) => address.trim())
      .filter((address) => address !== '');
    this.http = forService(SERVICE, options.http);
  }

  async alert(input: {
    subject: string;
    body: string;
    idempotencyKey?: string;
  }): Promise<void> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      'Content-Type': 'application/json',
    };
    // 작업 큐가 같은 알림을 다시 보낼 때(응답을 못 받았지만 서비스는 이미 보냈을 수 있다) 메일이 두 통 가지 않게 한다. 24시간 유효, 최대 256자.
    if (input.idempotencyKey) headers['Idempotency-Key'] = input.idempotencyKey;
    const res = await this.http(SEND_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        from: this.from,
        to: this.to,
        // 직접 부르는 길에서도 가림을 거친다: 큐를 거치지 않은 호출이 생겨도 본문이 그대로 나가지 않는다.
        subject: sanitizeAlertSubject(input.subject),
        text: sanitizeAlertBody(input.body),
      }),
    });
    // 2xx 응답의 본문(메일 id)은 쓰지 않지만 모양은 확인한다: 2xx인데 다른 모양이면 보낸 것이 아닐 수 있다.
    await readJson(SERVICE, res, isSendResponse).catch((error: unknown) => {
      if (error instanceof ExternalServiceError) {
        this.logger.warn(
          `운영자 알림 메일 발송 실패 kind=${error.kind} status=${error.status ?? '-'}`,
        );
      }
      throw error;
    });
  }
}
