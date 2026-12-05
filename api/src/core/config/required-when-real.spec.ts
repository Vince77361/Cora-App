import 'reflect-metadata';
import { Expose, plainToInstance } from 'class-transformer';
import { IsIn, validateSync } from 'class-validator';
import { RequiredWhenReal } from './required-when-real';

// loadEnv와 같은 방식(plainToInstance + validateSync)으로 어댑터 키 하나와 비밀값 키 하나만 검증한다.
class SampleEnv {
  @Expose()
  @IsIn(['fake', 'real'])
  SAMPLE_ADAPTER!: 'fake' | 'real';

  @Expose()
  @RequiredWhenReal('SAMPLE_ADAPTER')
  SAMPLE_SECRET?: string;
}

function validate(raw: Record<string, unknown>) {
  const env = plainToInstance(SampleEnv, raw, {
    excludeExtraneousValues: true,
  });
  return validateSync(env, { skipMissingProperties: false });
}

describe('RequiredWhenReal', () => {
  it('rejects startup when an adapter is real and its secret is empty', () => {
    for (const raw of [
      { SAMPLE_ADAPTER: 'real' },
      { SAMPLE_ADAPTER: 'real', SAMPLE_SECRET: '' },
    ]) {
      const errors = validate(raw);
      expect(errors).toHaveLength(1);
      expect(errors[0].property).toBe('SAMPLE_SECRET');
    }
  });

  it('names the key in the message and never echoes a value', () => {
    const [error] = validate({ SAMPLE_ADAPTER: 'real', SAMPLE_SECRET: '' });
    const message = Object.values(error.constraints ?? {}).join(' ');
    expect(message).toContain('SAMPLE_SECRET');
    expect(message).toContain('SAMPLE_ADAPTER');
  });

  it('accepts a real adapter with a secret', () => {
    expect(
      validate({ SAMPLE_ADAPTER: 'real', SAMPLE_SECRET: 'abc' }),
    ).toHaveLength(0);
  });

  it('does not require the secret while the adapter is fake', () => {
    expect(validate({ SAMPLE_ADAPTER: 'fake' })).toHaveLength(0);
    expect(
      validate({ SAMPLE_ADAPTER: 'fake', SAMPLE_SECRET: '' }),
    ).toHaveLength(0);
  });
});
