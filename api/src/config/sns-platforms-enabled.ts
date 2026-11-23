import { SNS_PLATFORMS } from '../integrations/platform-metrics';

// SNS_PLATFORMS_ENABLED(쉼표 구분)를 이름 목록으로 바꾼다. 이름이 SnsPlatform인지는 여기서 판단하지 않는다:
// 모르는 이름을 조용히 버리면 오타가 "안 켜짐"으로 숨으므로, 그대로 남겨 env 검증(IsIn)이 시작을 거부하게 한다.
// 대소문자도 고쳐 주지 않는다(같은 이유). 공백은 trim하고 빈 칸·중복은 지운다.
export function parseSnsPlatformsEnabled(raw: unknown): string[] {
  if (raw === undefined || raw === null) return [];
  const parts: unknown[] = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(',')
      : [raw];
  const names: string[] = [];
  for (const part of parts) {
    const name = String(part).trim();
    if (name !== '' && !names.includes(name)) names.push(name);
  }
  return names;
}

export const KNOWN_SNS_PLATFORMS: readonly string[] = SNS_PLATFORMS;
