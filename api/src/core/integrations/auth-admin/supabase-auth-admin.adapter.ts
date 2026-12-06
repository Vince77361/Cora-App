import { forService, type HttpFetch } from '../http/http-fetch';
import { ExternalServiceError } from '../http/external-service-error';
import { AuthAdminPort } from './auth-admin.port';

const SERVICE = 'auth-admin';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 오류 본문 크기 상한. 오류 JSON은 작아서 이보다 크면 Supabase의 응답이 아니라고 본다.
const MAX_ERROR_BODY_CHARS = 4096;

// 본문의 오류 코드만 본다(본문은 읽고 버린다, 로그·오류에 싣지 않는다).
// [확인 필요] 공식 오류 코드 문서는 클라이언트의 `error.code`가 user_not_found라고만 적고, 원시 응답 본문의 필드 이름
// (`error_code` 또는 `code`)과 HTTP 상태(404)는 적지 않았다. 둘 다 받아들이고, 스테이징에서 실제 응답을 한 번 보고 좁힌다.
async function isUserNotFound(res: Response): Promise<boolean> {
  try {
    const text = await res.text();
    if (text.length > MAX_ERROR_BODY_CHARS) return false;
    const body: unknown = JSON.parse(text);
    if (typeof body !== 'object' || body === null) return false;
    const { error_code: errorCode, code } = body as Record<string, unknown>;
    return errorCode === 'user_not_found' || code === 'user_not_found';
  } catch {
    // 본문이 JSON이 아니거나 읽다가 끊겼으면 확인할 수 없으므로 성공으로 보지 않는다.
    return false;
  }
}

// Supabase Auth 관리자 API로 인증 계정을 지운다. 서비스 역할 키는 모든 RLS를 우회하므로 이 어댑터만 쓰고 로그·오류에 넣지 않는다.
// 사양과 확인한 출처는 docs/integrations/supabase-auth.md "인증 계정 삭제".
export class SupabaseAuthAdminAdapter extends AuthAdminPort {
  private readonly http: HttpFetch;

  constructor(
    private readonly options: {
      supabaseUrl: string;
      serviceRoleKey: string;
      http: HttpFetch;
    },
  ) {
    super();
    this.http = forService(SERVICE, options.http);
  }

  async deleteUser(userId: string): Promise<void> {
    // 이 값이 그대로 주소의 경로가 된다. 형식이 틀리면 밖으로 내보내지 않는다.
    if (!UUID.test(userId)) {
      throw new ExternalServiceError(SERVICE, 'REJECTED');
    }
    if (!this.options.serviceRoleKey) {
      throw new ExternalServiceError(SERVICE, 'REJECTED');
    }
    const res = await this.http(
      `${this.options.supabaseUrl}/auth/v1/admin/users/${userId}`,
      {
        method: 'DELETE',
        headers: {
          apikey: this.options.serviceRoleKey,
          Authorization: `Bearer ${this.options.serviceRoleKey}`,
        },
      },
    );
    if (res.ok) {
      // 읽지 않은 본문이 연결을 붙잡지 않게 닫는다. 성공 응답의 본문은 쓰지도 남기지도 않는다.
      await res.body?.cancel().catch(() => undefined);
      return;
    }
    // 404를 모두 "이미 지움"으로 보면 주소·프로젝트가 잘못된 404에서도 인증 계정(전화번호)이 남은 채 탈퇴가 끝난다.
    // 그래서 본문의 오류 코드가 user_not_found일 때만 지운 것으로 본다: 정리 작업이 다시 돌아도 같은 결과여야 해서다.
    if (res.status === 404 && (await isUserNotFound(res))) return;
    await res.body?.cancel().catch(() => undefined);
    // 429는 잠시 뒤 다시 하면 되는 일이라 장애와 같게 다시 시도하게 한다.
    if (res.status >= 500 || res.status === 429) {
      throw new ExternalServiceError(SERVICE, 'UNAVAILABLE', res.status);
    }
    throw new ExternalServiceError(SERVICE, 'REJECTED', res.status);
  }
}
