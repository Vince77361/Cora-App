// 로그인 서비스의 관리자 기능 포트. 구현체는 IntegrationsModule이 AUTH_ADMIN_ADAPTER 값으로 고른다.
// 지금은 탈퇴 때 인증 계정을 지우는 일만 한다(Task 25). 네이버 로그인 중계가 생기면(Task 13) 같은 포트에 더한다.
export abstract class AuthAdminPort {
  // 인증 계정을 완전히 지운다(같은 번호로 다시 가입하면 새 계정이 생긴다). 이미 없으면 지운 것으로 본다(여러 번 불려도 같다).
  // 구현체는 오류 메시지에 계정 ID 말고 개인정보를 넣지 않는다.
  abstract deleteUser(userId: string): Promise<void>;
}
