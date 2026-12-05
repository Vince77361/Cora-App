import {
  signalWithTimeout,
  type HttpFetch,
} from '../../src/core/integrations/http/http-fetch';

export type FakeHttpRequest = {
  method: string;
  url: string;
  body: unknown;
  headers: Record<string, string>;
};

type Reply = (req: FakeHttpRequest) => Response | Promise<Response>;
type Rule = { method: string; urlPrefix: string; reply: Reply | 'hang' };

// 손으로 쓴 가짜 fetch. 테스트가 실제 외부 서비스로 나가지 않게, 맞는 규칙이 없으면 던진다.
// 규칙은 등록한 순서대로 보고 처음 맞는 것을 쓴다(메서드는 대소문자 무시, 주소는 앞부분 일치).
export class FakeHttpFetch {
  readonly requests: FakeHttpRequest[] = [];
  private readonly rules: Rule[] = [];

  on(method: string, urlPrefix: string, reply: Reply): this {
    this.rules.push({ method: method.toUpperCase(), urlPrefix, reply });
    return this;
  }

  // 응답이 오지 않는 서버. 시간 제한(timeoutMs)이나 호출한 쪽 signal이 끊어야만 끝난다.
  hang(method: string, urlPrefix: string): this {
    this.rules.push({
      method: method.toUpperCase(),
      urlPrefix,
      reply: 'hang',
    });
    return this;
  }

  readonly fetch: HttpFetch = async (url, init) => {
    const req: FakeHttpRequest = {
      method: (init?.method ?? 'GET').toUpperCase(),
      url,
      body: readBody(init?.body),
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
    };
    this.requests.push(req);
    const rule = this.rules.find(
      (r) => r.method === req.method && url.startsWith(r.urlPrefix),
    );
    if (!rule) {
      throw new Error(
        `FakeHttpFetch: ${req.method} ${url}에 맞는 규칙이 없어요. 테스트가 실제 서비스로 나가면 안 돼요.`,
      );
    }
    if (rule.reply === 'hang') {
      const signal = signalWithTimeout(init);
      return new Promise<Response>((_resolve, reject) => {
        if (signal.aborted) {
          reject(signal.reason as Error);
          return;
        }
        signal.addEventListener('abort', () => reject(signal.reason as Error), {
          once: true,
        });
      });
    }
    return rule.reply(req);
  };
}

// JSON 문자열이면 객체로 풀어 테스트가 필드를 바로 비교하게 한다. 그 밖의 본문은 문자열로 둔다.
function readBody(body: BodyInit | null | undefined): unknown {
  if (body === undefined || body === null) return undefined;
  if (typeof body === 'string') {
    try {
      return JSON.parse(body) as unknown;
    } catch {
      return body;
    }
  }
  if (body instanceof URLSearchParams) return body.toString();
  return body;
}
