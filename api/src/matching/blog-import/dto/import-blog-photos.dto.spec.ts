import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ImportBlogPhotosDto } from './import-blog-photos.dto';

const item = (k: number) => ({
  postLink: 'https://blog.naver.com/min_closet/224000000001',
  imageUrl: `https://postfiles.pstatic.net/min_closet/224000000001-${k}.jpg`,
});

function invalid(count: number): boolean {
  const body = {
    items: Array.from({ length: count }, (_, i) => item(i + 1)),
    rightsConfirmed: true,
  };
  return validateSync(plainToInstance(ImportBlogPhotosDto, body)).length > 0;
}

// 서버는 저장된 개수로 남은 칸을 세지 않으므로(Ruling P13) 한 요청이 받는 사진 수는 이 상한이 막는다.
describe('blog photo import body', () => {
  it('accepts one to three photos', () => {
    expect([1, 2, 3].map(invalid)).toEqual([false, false, false]);
  });

  it('rejects an empty import and more than three photos', () => {
    expect(invalid(0)).toBe(true);
    expect(invalid(4)).toBe(true);
  });
});
