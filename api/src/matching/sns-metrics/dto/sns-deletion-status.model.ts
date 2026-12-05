// 데이터 삭제 처리 상태. 콜백 컨트롤러는 문서에서 빠지므로 스키마 장식은 없다.
export interface SnsDeletionStatusModel {
  status: 'COMPLETED' | 'PENDING';
}
