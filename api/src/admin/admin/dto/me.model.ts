import { OperatorRole } from '@prisma/client';

// GET /admin/api/me. 웹이 머리글에 이름을 그리고 역할로 버튼을 고른다(서버가 다시 검사한다).
export class MeModel {
  login!: string;
  displayName!: string;
  role!: OperatorRole;
}
