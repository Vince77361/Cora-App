import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { securityLog } from '../../core/common/logging/security-log';
import { runWithRequestContext } from '../../core/common/request-context/request-context';
import { OpsError } from './ops-error';
import { ParsedOpsCommand, parseOpsArgs, usageLines } from './ops-args';
import { OpsResult, OpsService } from './ops.service';

export interface OpsRunResult {
  // 0 성공, 1 거절·실패·경고(커밋된 뒤의 단계에서 문제가 난 경우 포함).
  exitCode: 0 | 1;
  output: string[];
}

// 명령줄 인자를 읽어 OpsService의 명령을 실행하고 출력할 줄을 만든다. 프로세스를 끝내지 않으므로 테스트가 그대로 부른다.
@Injectable()
export class OpsRunner {
  constructor(private readonly service: OpsService) {}

  async run(argv: string[]): Promise<OpsRunResult> {
    const parsed = parseOpsArgs(argv);
    if (!parsed.ok) {
      return { exitCode: 1, output: [parsed.error, '', ...usageLines()] };
    }
    return this.execute(parsed.command);
  }

  // 명령 한 번이 하나의 요청처럼 로그에 묶이도록 요청 ID(ops:<명령>:<무작위>)를 정하고 보안 로그를 남긴다.
  // --operator와 --reason의 자유 입력은 로그에 넣지 않는다(감사 기록은 ops_audit_logs가 맡는다).
  execute(command: ParsedOpsCommand): Promise<OpsRunResult> {
    const name = command.spec.name;
    return runWithRequestContext(
      { requestId: `ops:${name}:${randomUUID()}` },
      async (): Promise<OpsRunResult> => {
        const v = command.values;
        const target = [
          v.collaboration,
          v.creator,
          v.payout,
          v.refund,
          v.payment,
          v.report,
          v.conversation,
          v.user,
          v.link,
          v.store,
          v.post,
        ].find((id): id is string => typeof id === 'string');
        const log = (result: 'ALLOWED' | 'DENIED' | 'FAILED') =>
          securityLog('OPS_COMMAND', { target, result, reason: name });
        let result: OpsResult;
        try {
          result = await this.dispatch(command);
        } catch (error) {
          // 규칙이 거절한 명령(OpsError)과 예상 못 한 실패를 구별한다.
          if (error instanceof OpsError) {
            log('DENIED');
            return { exitCode: 1, output: [error.message] };
          }
          log('FAILED');
          throw error;
        }
        const exitCode: 0 | 1 = result.warnings.length > 0 ? 1 : 0;
        log(exitCode === 0 ? 'ALLOWED' : 'FAILED');
        return {
          exitCode,
          output: [
            ...result.lines,
            ...result.warnings.map((w) => `경고: ${w}`),
            ...(result.warnings.length > 0
              ? [
                  '돈의 상태는 이미 커밋됐어요. show로 확인하고 필요한 retry-* 명령으로 이어 가세요.',
                ]
              : []),
          ],
        };
      },
    );
  }

  private dispatch(command: ParsedOpsCommand): Promise<OpsResult> {
    // 관리자 웹이 실행한 명령(operatorId가 있다)은 서버 전용 명령을 거절한다. 웹 서비스도 먼저 막지만,
    // 그 검사가 빠져도 웹 세션으로 운영자 계정을 만들거나 재설정할 수 없게 여기서 한 번 더 막는다.
    if (command.operatorId !== undefined && command.spec.cliOnly) {
      return Promise.reject(
        new OpsError(
          `${command.spec.name}은(는) 서버에서 yarn ops로만 실행할 수 있어요.`,
        ),
      );
    }
    const actor = {
      operator: command.operator,
      reason: command.reason,
      operatorId: command.operatorId,
    };
    const v = command.values;
    switch (command.spec.name) {
      case 'halt':
        return this.service.halt(v.collaboration as string, actor);
      case 'resume':
        return this.service.resume(v.collaboration as string, actor);
      case 'resume-settlement':
        return this.service.resumeSettlement(
          v.collaboration as string,
          v.views as number,
          actor,
        );
      case 'force-refund':
        return this.service.forceRefund(v.collaboration as string, actor);
      case 'force-payout':
        return this.service.forcePayout(
          v.collaboration as string,
          v.amount as number,
          actor,
        );
      case 'retry-payout':
        return this.service.retryPayout(v.payout as string, actor);
      case 'retry-refund':
        return this.service.retryRefund(v.refund as string, actor);
      case 'refund-payment':
        return this.service.refundPayment(v.payment as string, actor);
      case 'confirm-evidence':
        return this.service.confirmEvidence(v.collaboration as string, actor);
      case 'resolve-dispute':
        return this.service.resolveDispute(
          v.collaboration as string,
          v.views as number | undefined,
          actor,
        );
      case 'resolve-delivery':
        return this.service.resolveDelivery(
          v.collaboration as string,
          v.decision as 'confirm' | 'reject',
          actor,
        );
      case 'resolve-report':
        return this.service.resolveReport(v.report as string, actor);
      case 'unhide-content':
        return this.service.unhideContent(v.post as string, actor);
      case 'delete-content':
        return this.service.deleteContent(v.post as string, actor);
      case 'resolve-content-reports':
        return this.service.resolveContentReports(v.post as string, actor);
      case 'clear-creator-text':
        return this.service.clearCreatorText(
          v.user as string,
          v.field as string,
          actor,
        );
      case 'unbind-channel':
        return this.service.unbindChannel(
          v.creator as string,
          v.platform as string,
          actor,
        );
      case 'suspend-user':
        return this.service.suspendUser(v.user as string, actor);
      case 'suspend-reported-user':
        return this.service.suspendReportedUser(v.report as string, actor);
      case 'unsuspend-user':
        return this.service.unsuspendUser(v.user as string, actor);
      case 'resume-deletion':
        return this.service.resumeDeletion(v.user as string, actor);
      case 'show-conversation':
        return this.service.showConversation(
          v.conversation as string,
          v.limit as number | undefined,
          actor,
        );
      case 'show':
        return this.service.show(v.collaboration as string);
      case 'operator-add':
        return this.service.addOperator(
          {
            login: v.login as string,
            name: v.name as string,
            role: v.role as string,
          },
          actor,
        );
      case 'operator-disable':
        return this.service.disableOperator(v.login as string, actor);
      case 'operator-reset':
        return this.service.resetOperator(v.login as string, actor);
      case 'post-note':
        return this.service.postNote(
          v.conversation as string,
          v.text as string,
          actor,
        );
      case 'place-link-revoke':
        return this.service.revokePlaceLink(v.link as string, actor);
      case 'place-link-link':
        return this.service.linkPlace(
          v.store as string,
          v.source as string,
          v.external as string,
          actor,
        );
      default:
        return Promise.reject(
          new OpsError(`모르는 명령이에요: ${command.spec.name}`),
        );
    }
  }
}
