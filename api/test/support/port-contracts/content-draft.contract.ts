import type { ContentDraftPort } from '../../../src/core/integrations/content-draft/content-draft.port';

export interface ContentDraftHarness {
  port: ContentDraftPort;
}

const INPUT = {
  storeName: '한그릇 라멘',
  signatureMenu: '돈코츠 라멘 11,000원',
  bestShootingTime: '오후 3시 – 5시',
  intro: null,
};

export function contentDraftContract(
  make: () => Promise<ContentDraftHarness>,
): void {
  it.each(['CARD_NEWS', 'REELS_SCRIPT', 'BLOG'] as const)(
    'returns three scenes and a body for the %s draft',
    async (kind) => {
      const { port } = await make();
      const draft = await port.generate(INPUT, kind, 0);
      expect(draft.bodyLabel).not.toBe('');
      expect(draft.body).not.toBe('');
      expect(draft.scenes).toHaveLength(3);
      for (const scene of draft.scenes) {
        expect(scene.label).not.toBe('');
        expect(scene.text).not.toBe('');
        expect(typeof scene.usesPhoto).toBe('boolean');
      }
    },
  );

  it('returns a different draft when the version differs', async () => {
    const { port } = await make();
    const first = await port.generate(INPUT, 'BLOG', 0);
    const second = await port.generate(INPUT, 'BLOG', 1);
    expect(JSON.stringify(second)).not.toBe(JSON.stringify(first));
  });

  it('suggests exactly three guide scenes of at most 20 characters', async () => {
    const { port } = await make();
    const scenes = await port.generateGuideScenes({
      title: '여름 신상 룩북',
      format: 'REELS',
      brandName: '모아브',
      mustInclude: ['#광고'],
    });
    expect(scenes).toHaveLength(3);
    for (const scene of scenes) {
      expect(scene).not.toBe('');
      expect(scene.length).toBeLessThanOrEqual(20);
    }
  });

  it.each(['COMPLETED', 'DROPPED'] as const)(
    'writes a greeting of at most 300 characters for a %s collaboration',
    async (outcome) => {
      const { port } = await make();
      const text = await port.generateGreeting({
        myName: '하나',
        counterpartName: '모아브',
        outcome,
        contextLabel: '여름 신상 룩북',
      });
      expect(text).not.toBe('');
      expect(text.length).toBeLessThanOrEqual(300);
    },
  );
}
