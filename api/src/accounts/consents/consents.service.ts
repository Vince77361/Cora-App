import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ConsentKind } from '@prisma/client';
import { Clock } from '../../core/common/clock';
import { AppError } from '../../core/common/errors/app-error';
import { securityLog } from '../../core/common/logging/security-log';
import { RecordConsentsDto } from './dto/record-consents.dto';
import { ConsentRow, ConsentsRepository } from './consents.repository';

// 만 14세 확인은 한 번만 받는 사실이라 문서 버전을 따르지 않는다. 기록에는 고정 값을 둔다.
export const AGE_14_VERSION = '1';

export type ConsentReason = 'FIRST' | 'VERSION_CHANGED';

export interface ConsentStatus {
  consentRequired: boolean;
  // FIRST: 약관·방침 기록이 하나도 없는 사용자(첫 로그인). VERSION_CHANGED: 예전에 동의했지만 현재 버전은 아직.
  // 앱은 FIRST를 화면 없이 기록하고(A안), VERSION_CHANGED만 동의 화면을 띄운다.
  consentReason: ConsentReason | null;
  // 만 14세 확인을 지금 받아야 한다(REQUIRE_AGE_14이고 AGE_14 기록이 없음).
  ageConfirmationRequired: boolean;
}

interface Policy {
  termsVersion: string;
  privacyVersion: string;
  requireAge14: boolean;
}

// 동의를 한 사용자의 캐시 상한. 넘으면 먼저 넣은 것부터 뺀다(빠져도 한 번 더 조회할 뿐이다).
const POSITIVE_CACHE_MAX = 20_000;

@Injectable()
export class ConsentsService {
  // 동의 기록은 더하기만 하고 되돌리지 않으므로, "이 버전 조합에서 동의함"은 한 번 알면 계속 참이다.
  // 그래서 참인 결과만 서버 메모리에 둔다(userId → 그때의 요건). 버전이나 만 14세 요건이 바뀌면 키가 달라져 자연히 다시 조회한다.
  // 거짓은 두지 않는다: 방금 동의한 사용자가 캐시 때문에 계속 막히면 안 되고, 여러 서버 중 다른 서버에서 동의했을 수 있다.
  private readonly satisfied = new Map<string, string>();

  constructor(
    private readonly consents: ConsentsRepository,
    private readonly config: ConfigService,
    private readonly clock: Clock,
  ) {}

  async status(userId: string): Promise<ConsentStatus> {
    const policy = this.policy();
    const status = evaluate(await this.consents.listForUser(userId), policy);
    if (!status.consentRequired) this.remember(userId, policy);
    return status;
  }

  // 인증 가드 다음에 모든 요청이 거치는 길이라 캐시를 먼저 본다.
  async isSatisfied(userId: string): Promise<boolean> {
    if (this.satisfied.get(userId) === requirementKey(this.policy())) {
      return true;
    }
    return !(await this.status(userId)).consentRequired;
  }

  async record(userId: string, dto: RecordConsentsDto): Promise<void> {
    const policy = this.policy();
    // 앱이 오래된 약관을 보고 보낸 동의는 받지 않는다(409). 앱은 /config를 다시 읽어 한 번 더 보낸다.
    if (
      dto.termsVersion !== policy.termsVersion ||
      dto.privacyVersion !== policy.privacyVersion
    ) {
      securityLog('CONSENT_RECORDED', {
        userId,
        result: 'DENIED',
        reason: 'VERSION_MISMATCH',
      });
      throw new AppError('CONFLICT', '약관이 바뀌었어요. 다시 확인해 주세요.', {
        reason: 'CONSENT_VERSION_MISMATCH',
      });
    }
    const existing = await this.consents.listForUser(userId);
    const hasAge = existing.some((row) => row.kind === 'AGE_14');
    // 만 14세 확인이 필요한 사용자는 true를 보내야 한다. 확인 없이 약관만 기록하지 않는다.
    if (policy.requireAge14 && !hasAge && dto.ageOver14 !== true) {
      securityLog('CONSENT_RECORDED', {
        userId,
        result: 'DENIED',
        reason: 'AGE_14_REQUIRED',
      });
      throw new AppError('VALIDATION_FAILED', '만 14세 이상 확인이 필요해요.', {
        reason: 'AGE_14_REQUIRED',
      });
    }
    const recordedAt = this.clock.now();
    const rows: ConsentRow[] = [
      { kind: 'TERMS', version: policy.termsVersion },
      { kind: 'PRIVACY', version: policy.privacyVersion },
    ];
    // 이미 기록된 확인은 다시 쓰지 않는다(약관 버전이 바뀌어도 나이는 다시 묻지 않는다).
    if (dto.ageOver14 === true && !hasAge) {
      rows.push({ kind: 'AGE_14', version: AGE_14_VERSION });
    }
    await this.consents.record(
      userId,
      rows.map((row) => ({ ...row, via: dto.via, recordedAt })),
    );
    this.remember(userId, policy);
    // 어떤 버전에 어떤 경로로 동의했는지만 남긴다.
    securityLog('CONSENT_RECORDED', {
      userId,
      result: 'ALLOWED',
      reason: `${dto.via} ${rows.map((row) => row.kind).join('+')} terms=${policy.termsVersion} privacy=${policy.privacyVersion}`,
    });
  }

  private remember(userId: string, policy: Policy): void {
    this.satisfied.delete(userId);
    this.satisfied.set(userId, requirementKey(policy));
    if (this.satisfied.size > POSITIVE_CACHE_MAX) {
      const oldest = this.satisfied.keys().next();
      if (!oldest.done) this.satisfied.delete(oldest.value);
    }
  }

  // 환경 검증(loadEnv)이 이미 형식을 보장한다. 요청마다 읽어 시험이 값을 바꿔 끼울 수 있게 한다.
  private policy(): Policy {
    return {
      termsVersion: this.config.getOrThrow<string>('TERMS_VERSION'),
      privacyVersion: this.config.getOrThrow<string>('PRIVACY_VERSION'),
      requireAge14: this.config.get<boolean>('REQUIRE_AGE_14') !== false,
    };
  }
}

function requirementKey(policy: Policy): string {
  return `${policy.termsVersion}|${policy.privacyVersion}|${policy.requireAge14 ? 1 : 0}`;
}

function evaluate(rows: ConsentRow[], policy: Policy): ConsentStatus {
  const has = (kind: ConsentKind, version?: string) =>
    rows.some(
      (row) =>
        row.kind === kind && (version === undefined || row.version === version),
    );
  const ageMissing = policy.requireAge14 && !has('AGE_14');
  const consentRequired =
    !has('TERMS', policy.termsVersion) ||
    !has('PRIVACY', policy.privacyVersion) ||
    ageMissing;
  const everAgreed = has('TERMS') || has('PRIVACY');
  return {
    consentRequired,
    consentReason: !consentRequired
      ? null
      : everAgreed
        ? 'VERSION_CHANGED'
        : 'FIRST',
    ageConfirmationRequired: ageMissing,
  };
}
