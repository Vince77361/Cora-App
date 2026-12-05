import { forService, type HttpFetch } from '../http/http-fetch';
import { ExternalServiceError } from '../http/external-service-error';
import { AuthAdminPort } from './auth-admin.port';

const SERVICE = 'auth-admin';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    // 읽지 않은 본문이 연결을 붙잡지 않게 닫는다. 응답 본문은 쓰지도 남기지도 않는다.
    await res.body?.cancel().catch(() => undefined);
    // 이미 없는 계정(404)은 지운 것으로 본다: 정리 작업이 다시 돌아도 같은 결과여야 한다.
    if (res.ok || res.status === 404) return;
    if (res.status >= 500) {
      throw new ExternalServiceError(SERVICE, 'UNAVAILABLE', res.status);
    }
    throw new ExternalServiceError(SERVICE, 'REJECTED', res.status);
  }
}
