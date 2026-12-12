import type { Server } from 'http';
import request from 'supertest';

// 인스타그램을 새 SNS 연결 API로 실제 흐름대로 연결한다: begin이 준 주소의 state를 그대로 complete에 넘긴다.
// 가짜 연결 어댑터는 코드가 곧 계정 아이디라 handle을 코드로 보낸다(계정 id는 fake-instagram-{handle}).
// 앱이 SNS_TOKEN_KEY와 INSTAGRAM이 켜진 게이트로 만들어져 있어야 한다(setup-env의 기본값).
export async function connectInstagram(
  server: Server,
  auth: Record<string, string>,
  handle: string,
): Promise<void> {
  const begun = await request(server)
    .post('/sns/connections/instagram/connect')
    .set(auth)
    .expect(200);
  const connectUrl = (begun.body as { connectUrl: string }).connectUrl;
  const state = new URL(connectUrl).searchParams.get('state');
  if (state === null) throw new Error('no state in connectUrl');
  await request(server)
    .post('/sns/connections/instagram/connect/complete')
    .set(auth)
    .send({ code: handle, state })
    .expect(200);
}
