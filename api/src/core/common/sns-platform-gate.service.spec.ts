import { ConfigService } from '@nestjs/config';
import { SnsPlatformGate } from './sns-platform-gate.service';

function configOf(values: Record<string, unknown>): ConfigService {
  return { get: (key: string) => values[key] } as unknown as ConfigService;
}

describe('SnsPlatformGate', () => {
  it('reads the enabled list from config', () => {
    const gate = new SnsPlatformGate(
      configOf({ SNS_PLATFORMS_ENABLED: ['TIKTOK'] }),
    );
    expect(gate.isOpen('TIKTOK')).toBe(true);
    expect(gate.isOpen('THREADS')).toBe(false);
    expect(gate.isOpen('INSTAGRAM')).toBe(false);
    expect(gate.openPlatforms()).toEqual(['TIKTOK']);
  });

  it('treats a missing config value as all closed', () => {
    expect(new SnsPlatformGate(configOf({})).openPlatforms()).toEqual([]);
    expect(new SnsPlatformGate(undefined).isOpen('TIKTOK')).toBe(false);
  });

  it('builds a gate directly from a list for tests and callers without config', () => {
    const gate = SnsPlatformGate.of(['THREADS', 'NAVER_BLOG']);
    expect(gate.openPlatforms()).toEqual(['THREADS']);
    expect(gate.isOpen('THREADS')).toBe(true);
  });
});
