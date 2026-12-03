import { PrinciplesService } from '../principles/principles.service';
import { VisibilityRepository } from './visibility.repository';
import { VisibilityService } from './visibility.service';

describe('VisibilityService.recommendationExclusions', () => {
  it('asks for the creators with an unfinished collaboration with this advertiser', async () => {
    const asked: string[] = [];
    const repository = {
      openCollaborationCreatorIds: (commissionerId: string) => {
        asked.push(commissionerId);
        return Promise.resolve(new Set(['creator-1']));
      },
    } as unknown as VisibilityRepository;
    const service = new VisibilityService(
      null as unknown as PrinciplesService,
      repository,
    );

    const result = await service.recommendationExclusions({
      userId: 'owner-1',
      kind: 'STORE',
    });

    expect(asked).toEqual(['owner-1']);
    expect([...result]).toEqual(['creator-1']);
  });
});
