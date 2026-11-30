import { JobHandlerRegistry } from './job-handler-registry';

describe('JobHandlerRegistry', () => {
  it('lists the names that have a handler and refuses a second handler for one name', () => {
    const registry = new JobHandlerRegistry();
    expect(registry.registeredNames()).toEqual([]);
    registry.register('settle', () => Promise.resolve());
    registry.register('draft-file-cleanup', () => Promise.resolve());
    expect(registry.registeredNames()).toEqual([
      'settle',
      'draft-file-cleanup',
    ]);
    expect(() => registry.register('settle', () => Promise.resolve())).toThrow(
      '이미 처리기가 등록된 작업이에요',
    );
  });
});
