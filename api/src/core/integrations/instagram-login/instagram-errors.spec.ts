import { ExternalServiceError } from '../http/external-service-error';
import {
  SnsPersonalAccountError,
  SnsRateLimitedError,
  SnsTokenExpiredError,
} from '../platform-metrics';
import { toPortError } from './instagram-errors';

const graphError = (code: number, message = 'something went wrong') => ({
  error: { message, type: 'OAuthException', code, fbtrace_id: 'trace' },
});

const usageHeader = (minutes: number) =>
  new Headers({
    'x-business-use-case-usage': JSON.stringify({
      '17841400000000000': [
        {
          type: 'instagram',
          call_count: 100,
          total_cputime: 25,
          total_time: 25,
          estimated_time_to_regain_access: minutes,
        },
      ],
    }),
  });

describe('toPortError', () => {
  it('maps code 190 to SnsTokenExpiredError', () => {
    const error = toPortError(graphError(190), 400, new Headers());
    expect(error).toBeInstanceOf(SnsTokenExpiredError);
  });

  it.each([4, 17, 613, 80002])(
    'maps code %i to SnsRateLimitedError with retry seconds from estimated_time_to_regain_access minutes',
    (code) => {
      const error = toPortError(graphError(code), 400, usageHeader(19));
      expect(error).toBeInstanceOf(SnsRateLimitedError);
      expect((error as SnsRateLimitedError).retryAfterSeconds).toBe(1140);
    },
  );

  it('gives null retry seconds when the usage header is missing or unreadable', () => {
    const missing = toPortError(graphError(80002), 400, new Headers());
    expect((missing as SnsRateLimitedError).retryAfterSeconds).toBeNull();
    const broken = toPortError(
      graphError(80002),
      400,
      new Headers({ 'x-business-use-case-usage': 'not json' }),
    );
    expect((broken as SnsRateLimitedError).retryAfterSeconds).toBeNull();
  });

  it("maps code 10 with 'not business or creator' to SnsPersonalAccountError", () => {
    const error = toPortError(
      graphError(
        10,
        '(#10) Access is denied because the instagram account type is not business or creator.',
      ),
      400,
      new Headers(),
    );
    expect(error).toBeInstanceOf(SnsPersonalAccountError);
  });

  it('keeps other code 10 failures as ExternalServiceError', () => {
    const error = toPortError(
      graphError(10, '(#10) Not enough viewers for the media'),
      400,
      new Headers(),
    );
    expect(error).toBeInstanceOf(ExternalServiceError);
  });

  it('maps other 4xx and 5xx to ExternalServiceError', () => {
    const rejected = toPortError(graphError(100), 400, new Headers());
    expect(rejected).toBeInstanceOf(ExternalServiceError);
    expect(rejected).toMatchObject({ kind: 'REJECTED', status: 400 });
    const down = toPortError(undefined, 503, new Headers());
    expect(down).toMatchObject({ kind: 'UNAVAILABLE', status: 503 });
  });

  it('maps the code exchange error shape to a rejected ExternalServiceError', () => {
    const error = toPortError(
      {
        error_type: 'OAuthException',
        code: 400,
        error_message: 'Matching code was not found or was already used',
      },
      400,
      new Headers(),
    );
    expect(error).toBeInstanceOf(ExternalServiceError);
    expect(error).toMatchObject({ kind: 'REJECTED', status: 400 });
    expect(error.message).toBe('instagram REJECTED 400');
  });

  it('never puts the token, code or secret into error messages', () => {
    const secret = 'EAAC-TOKEN-123';
    const bodies: [unknown, number][] = [
      [graphError(190, `Invalid OAuth access token ${secret}`), 400],
      [graphError(80002, `rate limited ${secret}`), 400],
      [graphError(10, `not business or creator ${secret}`), 400],
      [graphError(100, `bad request ${secret}`), 400],
      [{ error_type: 'OAuthException', code: 400, error_message: secret }, 400],
      [graphError(1, secret), 500],
    ];
    for (const [body, status] of bodies) {
      const error = toPortError(body, status, new Headers());
      expect(error.message).not.toContain(secret);
      expect(error.name).not.toContain(secret);
      expect(String(error)).not.toContain(secret);
    }
  });
});
