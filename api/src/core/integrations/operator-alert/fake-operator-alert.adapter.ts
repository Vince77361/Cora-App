import { Logger } from '@nestjs/common';
import { OperatorAlertPort } from './operator-alert.port';
import { sanitizeAlertSubject } from './sanitize-alert-body';

export class FakeOperatorAlertAdapter extends OperatorAlertPort {
  private readonly logger = new Logger(FakeOperatorAlertAdapter.name);

  alert(input: { subject: string; body: string }): Promise<void> {
    // 본문에는 개인정보가 들어갈 수 있어 제목만 로그에 남긴다. 제목도 같은 가림을 거치고 한 줄로 만든다(로그 줄 주입 방지).
    this.logger.log(
      `운영자 알림(가짜) subject=${sanitizeAlertSubject(input.subject)}`,
    );
    return Promise.resolve();
  }
}
