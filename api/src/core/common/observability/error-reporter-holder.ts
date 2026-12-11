import { Injectable } from '@nestjs/common';
import {
  NoopErrorReporter,
  type ErrorReportContext,
  type ErrorReporter,
} from './error-reporter';

// 서비스가 주입받아 쓰는 오류 보고 창구. 진짜 보고기는 Nest가 앱을 만들기 전에 main.ts가 SDK와 함께 만들어야 해서
// (시작 중 오류도 잡으려고) 주입 대상이 될 수 없다. 그래서 이 창구가 처음에는 아무것도 안 하다가,
// setupApp이 main.ts의 보고기를 넘겨 주면 그리로 전달한다. 시험 앱은 넘기지 않아 SDK가 켜지지 않는다.
@Injectable()
export class ErrorReporterHolder implements ErrorReporter {
  private current: ErrorReporter = new NoopErrorReporter();

  use(reporter: ErrorReporter): void {
    this.current = reporter;
  }

  report(error: unknown, context: ErrorReportContext): void {
    this.current.report(error, context);
  }
}
