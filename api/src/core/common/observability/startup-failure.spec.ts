import type { ErrorReporter } from './error-reporter';
import { exitOnStartupFailure } from './startup-failure';

class FakeReporter implements ErrorReporter {
  reports: unknown[] = [];
  flushed: number[] = [];
  flushFails = false;
  report(error: unknown): void {
    this.reports.push(error);
  }
  flush(timeoutMs: number): Promise<void> {
    this.flushed.push(timeoutMs);
    return this.flushFails
      ? Promise.reject(new Error('network'))
      : Promise.resolve();
  }
}

describe('exitOnStartupFailure', () => {
  it('logs, reports, flushes for at most 2 seconds and then exits with code 1', async () => {
    const reporter = new FakeReporter();
    const logs: unknown[][] = [];
    const exits: number[] = [];
    const error = new Error('EADDRINUSE');
    await exitOnStartupFailure(error, reporter, {
      log: (...args) => logs.push(args),
      exit: (code) => exits.push(code),
    });
    expect(logs).toHaveLength(1);
    expect(reporter.reports).toEqual([error]);
    expect(reporter.flushed).toEqual([2000]);
    expect(exits).toEqual([1]);
  });

  it('still exits with code 1 when no reporter exists yet', async () => {
    const exits: number[] = [];
    await exitOnStartupFailure(new Error('env'), undefined, {
      log: () => undefined,
      exit: (code) => exits.push(code),
    });
    expect(exits).toEqual([1]);
  });

  it('still exits with code 1 when the reporter fails', async () => {
    const reporter = new FakeReporter();
    reporter.flushFails = true;
    const exits: number[] = [];
    await exitOnStartupFailure(new Error('x'), reporter, {
      log: () => undefined,
      exit: (code) => exits.push(code),
    });
    expect(exits).toEqual([1]);
  });
});
