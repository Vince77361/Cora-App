import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { FindBranchesQueryDto } from './manual-store.dto';
import { NaverSearchQueryDto } from './naver-search-query.dto';

function invalid(cls: new () => object, body: object): boolean {
  return validateSync(plainToInstance(cls, body)).length > 0;
}

describe('control characters in naver search input', () => {
  it('accepts an ordinary store name', () => {
    expect(invalid(FindBranchesQueryDto, { name: '한그릇 라멘' })).toBe(false);
    expect(invalid(NaverSearchQueryDto, { name: '한그릇 라멘' })).toBe(false);
  });

  it.each([
    ['a newline', '한그릇\n라멘'],
    ['a NUL', '한그릇\u0000라멘'],
    ['a line separator', '한그릇 라멘'],
    ['a paragraph separator', '한그릇 라멘'],
  ])('rejects %s in the branch lookup name', (_label, name) => {
    expect(invalid(FindBranchesQueryDto, { name })).toBe(true);
  });

  it.each([
    ['a line separator in the name', { name: '한그릇 라멘' }],
    ['a paragraph separator in the area', { name: '한그릇', area: '성수 동' }],
    ['a newline in the area', { name: '한그릇', area: '성수\n동' }],
  ])('rejects %s of the naver search', (_label, body) => {
    expect(invalid(NaverSearchQueryDto, body)).toBe(true);
  });
});
