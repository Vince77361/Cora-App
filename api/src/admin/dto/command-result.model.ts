// POST /admin/api/commands/:name 응답. 명령줄(yarn ops)이 찍는 줄 그대로다(설계 3.9, R9).
// 규칙이 거절한 명령(예: 이미 REFUNDED인 협업의 force-refund)도 200에 exitCode 1과 그 문구로 온다.
export class CommandResultModel {
  exitCode!: 0 | 1;
  lines!: string[];
}
