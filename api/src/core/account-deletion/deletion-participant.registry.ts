import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { DiscoveryService } from '@nestjs/core';
import {
  ACCOUNT_DELETION_PARTICIPANT,
  AccountDeletionParticipant,
  DEFAULT_DELETION_ORDER,
} from './account-deletion.participant';

// 앱이 뜰 때 한 번 모아 순서대로 둔다. 순서는 (order, name)이라 서버를 다시 켜도 같다.
@Injectable()
export class DeletionParticipantRegistry implements OnApplicationBootstrap {
  private sorted: AccountDeletionParticipant[] = [];

  constructor(private readonly discovery: DiscoveryService) {}

  onApplicationBootstrap(): void {
    const found = this.discovery
      .getProviders()
      .filter(
        (wrapper) =>
          wrapper.metatype &&
          Reflect.getMetadata(
            ACCOUNT_DELETION_PARTICIPANT,
            wrapper.metatype,
          ) === true &&
          wrapper.instance,
      )
      .map((wrapper) => wrapper.instance as AccountDeletionParticipant);
    const names = new Set<string>();
    for (const participant of found) {
      // 이름이 겹치면 오류 기록과 정리 순서가 모호해지므로 시작할 때 드러낸다.
      if (names.has(participant.name)) {
        throw new Error(`탈퇴 참여자 이름이 겹쳐요: ${participant.name}`);
      }
      names.add(participant.name);
    }
    this.sorted = [...found].sort(
      (a, b) =>
        (a.order ?? DEFAULT_DELETION_ORDER) -
          (b.order ?? DEFAULT_DELETION_ORDER) || a.name.localeCompare(b.name),
    );
  }

  list(): readonly AccountDeletionParticipant[] {
    return this.sorted;
  }

  names(): string[] {
    return this.sorted.map((p) => p.name);
  }
}
