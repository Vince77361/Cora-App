import {
  createPublicKey,
  generateKeyPairSync,
  type KeyObject,
} from 'node:crypto';

// 테스트마다 새로 만든 일회용 RSA 키로 서비스 계정 키 파일 모양의 JSON을 만든다. 실제 서비스의 키가 아니다.
// 서명을 검증할 수 있게 공개 키도 함께 돌려준다.
export function throwawayServiceAccount(
  fields: { projectId?: string; clientEmail?: string } = {},
): { json: string; publicKey: KeyObject } {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const json = JSON.stringify({
    type: 'service_account',
    project_id: fields.projectId ?? 'cora-test',
    client_email:
      fields.clientEmail ?? 'push@cora-test.iam.gserviceaccount.example',
    private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  });
  return { json, publicKey: createPublicKey(privateKey) };
}
