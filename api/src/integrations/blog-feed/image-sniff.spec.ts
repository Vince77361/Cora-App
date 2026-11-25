import { sniffImage } from './image-sniff';

describe('sniffImage', () => {
  it('recognizes jpeg and png by magic bytes and rejects gif and webp', () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const png = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
    ]);
    const gif = Buffer.from('GIF89a', 'ascii');
    const webp = Buffer.concat([
      Buffer.from('RIFF', 'ascii'),
      Buffer.from([0x10, 0x00, 0x00, 0x00]),
      Buffer.from('WEBPVP8 ', 'ascii'),
    ]);

    expect(sniffImage(jpeg)).toBe('image/jpeg');
    expect(sniffImage(png)).toBe('image/png');
    expect(sniffImage(gif)).toBeNull();
    expect(sniffImage(webp)).toBeNull();
    // 너무 짧거나 비었거나, 앞부분만 닮은 바이트도 거른다.
    expect(sniffImage(Buffer.alloc(0))).toBeNull();
    expect(sniffImage(Buffer.from([0xff, 0xd8]))).toBeNull();
    expect(sniffImage(png.subarray(0, 7))).toBeNull();
    expect(sniffImage(Buffer.from('<html>', 'ascii'))).toBeNull();
  });
});
