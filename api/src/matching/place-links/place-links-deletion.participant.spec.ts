import { PlaceLinksDeletionParticipant } from './place-links-deletion.participant';
import { PlaceLinksService } from './place-links.service';

const USER = '11111111-1111-4111-8111-111111111111';

class FakePlaceLinksService extends PlaceLinksService {
  revoked: string[] = [];
  constructor() {
    super(null as never, null as never, null as never);
  }
  revokeAllForDeletedOwner(ownerId: string) {
    this.revoked.push(ownerId);
    return Promise.resolve();
  }
}

describe('PlaceLinksDeletionParticipant', () => {
  let service: FakePlaceLinksService;
  let participant: PlaceLinksDeletionParticipant;

  beforeEach(() => {
    service = new FakePlaceLinksService();
    participant = new PlaceLinksDeletionParticipant(service);
  });

  it('revokes the place links of the leaving owner', async () => {
    await participant.cleanup(USER);
    expect(service.revoked).toEqual([USER]);
  });

  it('can run again and leaves the same result', async () => {
    await participant.cleanup(USER);
    await participant.cleanup(USER);
    expect(service.revoked).toEqual([USER, USER]);
  });

  it('never blocks deletion', async () => {
    expect(await participant.blockers()).toEqual([]);
  });

  it('runs before the stores participant anonymizes the store', () => {
    // stores 참여자의 order는 60이다. 가게가 멀쩡할 때 먼저 풀어야 한다.
    expect(participant.order).toBeLessThan(60);
  });
});
