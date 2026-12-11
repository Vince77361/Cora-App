import { Logger } from '@nestjs/common';
import { FakeClock } from '../../../test/support/fake-clock';
import { FakeWindowCounterStore } from '../../../test/support/fake-window-counter-store';
import {
  FAIL_OPEN_WARN_INTERVAL_MS,
  UPLOAD_URL_LIMIT,
  UPLOAD_URL_WINDOW_MS,
  UploadRateLimiter,
  uploadUrlKey,
} from './upload-rate-limiter';

describe('UploadRateLimiter', () => {
  let clock: FakeClock;
  let store: FakeWindowCounterStore;
  let limiter: UploadRateLimiter;
  let warn: jest.SpyInstance<
    void,
    [message: unknown, ...optionalParams: unknown[]]
  >;

  beforeEach(() => {
    clock = new FakeClock();
    store = new FakeWindowCounterStore();
    limiter = new UploadRateLimiter(store, clock);
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });
  afterEach(() => warn.mockRestore());

  it('allows up to the limit and then refuses', async () => {
    for (let i = 0; i < UPLOAD_URL_LIMIT; i++) {
      expect(await limiter.tryAcquire('a')).toBe(true);
    }
    expect(await limiter.tryAcquire('a')).toBe(false);
  });

  it('counts each user separately', async () => {
    for (let i = 0; i < UPLOAD_URL_LIMIT; i++) await limiter.tryAcquire('a');
    expect(await limiter.tryAcquire('b')).toBe(true);
  });

  it('does not count a refused attempt', async () => {
    for (let i = 0; i < UPLOAD_URL_LIMIT; i++) await limiter.tryAcquire('a');
    for (let i = 0; i < 5; i++) await limiter.tryAcquire('a');
    clock.advance(UPLOAD_URL_WINDOW_MS + 1);
    expect(await limiter.tryAcquire('a')).toBe(true);
  });

  it('keeps counting inside the window and frees slots after it', async () => {
    for (let i = 0; i < UPLOAD_URL_LIMIT; i++) await limiter.tryAcquire('a');
    clock.advance(UPLOAD_URL_WINDOW_MS - 1);
    expect(await limiter.tryAcquire('a')).toBe(false);
    clock.advance(2);
    expect(await limiter.tryAcquire('a')).toBe(true);
  });

  it('release gives one slot back', async () => {
    for (let i = 0; i < UPLOAD_URL_LIMIT; i++) await limiter.tryAcquire('a');
    await limiter.release('a');
    expect(await limiter.tryAcquire('a')).toBe(true);
    expect(await limiter.tryAcquire('a')).toBe(false);
  });

  it('release for an unknown user does nothing', async () => {
    await expect(limiter.release('nobody')).resolves.toBeUndefined();
  });

  it('keys the count by user under the cora:upload-url prefix', async () => {
    await limiter.tryAcquire('user-1');
    expect(uploadUrlKey('user-1')).toBe('cora:upload-url:user-1');
    expect(store.count(uploadUrlKey('user-1'))).toBe(1);
  });

  describe('when the store is unreachable', () => {
    beforeEach(() => {
      store.fail = true;
    });

    it('lets the request through and logs only the error name', async () => {
      expect(await limiter.tryAcquire('a')).toBe(true);
      expect(warn).toHaveBeenCalledTimes(1);
      const message = String(warn.mock.calls[0]?.[0]);
      expect(message).toContain('Error');
      expect(message).not.toContain('redis down');
    });

    it('release does not throw', async () => {
      await expect(limiter.release('a')).resolves.toBeUndefined();
      expect(warn).toHaveBeenCalledTimes(1);
    });

    it('logs the warning only once a minute however many requests come', async () => {
      for (let i = 0; i < 5; i++) {
        expect(await limiter.tryAcquire('a')).toBe(true);
      }
      await limiter.release('a');
      expect(warn).toHaveBeenCalledTimes(1);
    });

    it('logs again once the minute has passed', async () => {
      await limiter.tryAcquire('a');
      clock.advance(FAIL_OPEN_WARN_INTERVAL_MS - 1);
      await limiter.tryAcquire('a');
      expect(warn).toHaveBeenCalledTimes(1);

      clock.advance(1);
      await limiter.tryAcquire('a');
      expect(warn).toHaveBeenCalledTimes(2);
    });
  });
});
