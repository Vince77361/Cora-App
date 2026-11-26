import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { RunCommandDto } from './run-command.dto';

const ID = '0b6f1c2e-3a4d-4e5f-8a9b-0c1d2e3f4a5b';

// 전역 ValidationPipe와 같은 설정으로 본다.
async function errorsOf(body: Record<string, unknown>): Promise<string[]> {
  const dto = plainToInstance(RunCommandDto, body);
  const errors = await validate(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return errors.map((e) => e.property);
}

describe('RunCommandDto', () => {
  it('rejects a reason with control characters, line breaks included', async () => {
    for (const reason of [
      '사장님 요청\u0000으로 확인',
      '사장님 요청\n으로 확인',
      '사장님 요청\r으로 확인',
      '사장님\t요청으로 확인',
      '사장님 요청\u007f으로 확인',
      '사장님 요청\u0085으로 확인',
      '사장님 요청\u2028으로 확인',
    ]) {
      expect(await errorsOf({ values: { collaboration: ID }, reason })).toEqual(
        ['reason'],
      );
    }
    expect(
      await errorsOf({
        values: { collaboration: ID },
        reason: '사장님 요청으로 확인',
      }),
    ).toEqual([]);
  });
});
