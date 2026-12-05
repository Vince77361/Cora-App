import { createHmac } from 'crypto';
import { parseMetaSignedRequest } from './meta-signed-request';

const SECRET = 'test-meta-secret';

function b64(value: string | Buffer): string {
  return Buffer.from(value).toString('base64url');
}

// 시험 안에서 Meta와 같은 방식(payload를 HMAC-SHA256)으로 서명한다.
function signed(
  payload: Record<string, unknown>,
  secret = SECRET,
): { encoded: string; sig: string; raw: string } {
  const encoded = b64(JSON.stringify(payload));
  const sig = createHmac('sha256', secret).update(encoded).digest('base64url');
  return { encoded, sig, raw: `${sig}.${encoded}` };
}

const GOOD = { algorithm: 'HMAC-SHA256', user_id: '17841400000000000' };

describe('parseMetaSignedRequest', () => {
  it('accepts a correctly signed request and returns the user id', () => {
    const { raw } = signed({ ...GOOD, issued_at: 1765000000 });
    expect(parseMetaSignedRequest(raw, SECRET)).toEqual({
      userId: '17841400000000000',
      issuedAt: 1765000000,
    });
  });

  it('returns a null issuedAt when issued_at is not a number', () => {
    const { raw } = signed({ ...GOOD, issued_at: 'yesterday' });
    expect(parseMetaSignedRequest(raw, SECRET)).toEqual({
      userId: '17841400000000000',
      issuedAt: null,
    });
  });

  it('accepts a lower-case algorithm name', () => {
    const { raw } = signed({ ...GOOD, algorithm: 'hmac-sha256' });
    expect(parseMetaSignedRequest(raw, SECRET)?.userId).toBe(
      '17841400000000000',
    );
  });

  it('rejects a tampered signature', () => {
    const { encoded, sig } = signed(GOOD);
    const flipped = (sig[0] === 'A' ? 'B' : 'A') + sig.slice(1);
    expect(parseMetaSignedRequest(`${flipped}.${encoded}`, SECRET)).toBeNull();
  });

  it('rejects a tampered payload', () => {
    const { sig } = signed(GOOD);
    const other = b64(JSON.stringify({ ...GOOD, user_id: '999' }));
    expect(parseMetaSignedRequest(`${sig}.${other}`, SECRET)).toBeNull();
  });

  it('rejects a request signed with another secret', () => {
    const { raw } = signed(GOOD, 'another-secret');
    expect(parseMetaSignedRequest(raw, SECRET)).toBeNull();
  });

  it('rejects an algorithm other than HMAC-SHA256', () => {
    const { raw } = signed({ ...GOOD, algorithm: 'HMAC-SHA1' });
    expect(parseMetaSignedRequest(raw, SECRET)).toBeNull();
  });

  it('rejects input without exactly one dot', () => {
    const { encoded, sig } = signed(GOOD);
    expect(parseMetaSignedRequest(`${sig}${encoded}`, SECRET)).toBeNull();
    expect(
      parseMetaSignedRequest(`${sig}.${encoded}.extra`, SECRET),
    ).toBeNull();
    expect(parseMetaSignedRequest('', SECRET)).toBeNull();
  });

  it('rejects input longer than 4096 characters', () => {
    const { raw } = signed({ ...GOOD, padding: 'x'.repeat(5000) });
    expect(raw.length).toBeGreaterThan(4096);
    expect(parseMetaSignedRequest(raw, SECRET)).toBeNull();
  });

  it('rejects a payload without a string user_id', () => {
    expect(
      parseMetaSignedRequest(signed({ algorithm: 'HMAC-SHA256' }).raw, SECRET),
    ).toBeNull();
    expect(
      parseMetaSignedRequest(
        signed({ algorithm: 'HMAC-SHA256', user_id: 123 }).raw,
        SECRET,
      ),
    ).toBeNull();
    expect(
      parseMetaSignedRequest(
        signed({ algorithm: 'HMAC-SHA256', user_id: '' }).raw,
        SECRET,
      ),
    ).toBeNull();
  });

  it('rejects an empty secret', () => {
    const { raw } = signed(GOOD, '');
    expect(parseMetaSignedRequest(raw, '')).toBeNull();
  });

  it('rejects a payload that is not JSON', () => {
    const encoded = b64('not json');
    const sig = createHmac('sha256', SECRET)
      .update(encoded)
      .digest('base64url');
    expect(parseMetaSignedRequest(`${sig}.${encoded}`, SECRET)).toBeNull();
  });
});
