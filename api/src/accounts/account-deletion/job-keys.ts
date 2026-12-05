// 사용자마다 정리 작업은 하나다. 같은 키로 다시 올려도 대기 중인 작업은 한 번만 남는다.
export const accountDeletionJobKey = (userId: string): string =>
  `account-deletion:${userId}`;
