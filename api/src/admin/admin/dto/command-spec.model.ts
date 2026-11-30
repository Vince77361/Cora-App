import type { FlagKind } from '../../ops/commands/command-specs';

export class CommandFlagModel {
  name!: string;
  kind!: FlagKind;
  help!: string;
  optional!: boolean;
  // text 값이 이 중 하나여야 할 때(웹이 고르기 칸으로 그린다). 없으면 null.
  choices!: string[] | null;
}

// GET /admin/api/commands의 한 줄. 이 운영자가 실행할 수 있는 명령만 내려 준다(웹은 이 목록으로 버튼을 그린다).
export class CommandSpecModel {
  name!: string;
  summary!: string;
  // true면 사유(reason) 없이 실행한다(show).
  readOnly!: boolean;
  // true면 실행 요청에 새 인증 코드(stepUpCode)가 필요하다(돈 명령).
  needsStepUp!: boolean;
  flags!: CommandFlagModel[];
}
