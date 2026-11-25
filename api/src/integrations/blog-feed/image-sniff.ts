const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff]);
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// 파일 앞 바이트(매직 넘버)로 형식을 정한다. 응답의 Content-Type은 보내는 쪽이 마음대로 적을 수 있어 믿지 않는다.
// 사진 업로드 규칙이 JPEG·PNG만 받으므로 GIF·WebP 등은 모두 null이다.
export function sniffImage(bytes: Buffer): 'image/jpeg' | 'image/png' | null {
  if (startsWith(bytes, PNG_MAGIC)) return 'image/png';
  if (startsWith(bytes, JPEG_MAGIC)) return 'image/jpeg';
  return null;
}

function startsWith(bytes: Buffer, magic: Buffer): boolean {
  return (
    bytes.length >= magic.length &&
    bytes.subarray(0, magic.length).equals(magic)
  );
}
