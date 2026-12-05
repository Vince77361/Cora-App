import { createPrivateKey, type KeyObject } from 'node:crypto';

export interface FcmServiceAccount {
  projectId: string;
  clientEmail: string;
  privateKey: KeyObject;
}

// FCM_SERVICE_ACCOUNT_JSON(서비스 계정 키 파일의 내용)을 읽는다. 시작할 때 한 번 불러 잘못된 값이면 서버가 시작을 거부하게 한다.
// 오류 메시지에는 값의 어떤 부분도 싣지 않는다(개인 키가 로그에 남으면 안 된다). 던지는 쪽은 "형식이 틀렸다"만 안다.
export function parseFcmServiceAccount(raw: string): FcmServiceAccount {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error('FCM_SERVICE_ACCOUNT_JSON이 JSON이 아니에요.');
  }
  const record =
    typeof value === 'object' && value !== null
      ? (value as Record<string, unknown>)
      : {};
  const { project_id: projectId, client_email: clientEmail } = record;
  const pem = record.private_key;
  if (
    typeof projectId !== 'string' ||
    projectId === '' ||
    typeof clientEmail !== 'string' ||
    clientEmail === '' ||
    typeof pem !== 'string' ||
    pem === ''
  ) {
    throw new Error(
      'FCM_SERVICE_ACCOUNT_JSON에 project_id, client_email, private_key가 있어야 해요.',
    );
  }
  let privateKey: KeyObject;
  try {
    privateKey = createPrivateKey(pem);
  } catch {
    throw new Error('FCM_SERVICE_ACCOUNT_JSON의 private_key를 읽을 수 없어요.');
  }
  if (privateKey.asymmetricKeyType !== 'rsa') {
    throw new Error(
      'FCM_SERVICE_ACCOUNT_JSON의 private_key는 RSA 키여야 해요.',
    );
  }
  return { projectId, clientEmail, privateKey };
}
