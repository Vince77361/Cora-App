import { instagramRedirectUri } from './instagram-redirect-uri';

describe('instagramRedirectUri', () => {
  it('appends the callback path to the base', () => {
    expect(instagramRedirectUri('https://api.example.com')).toBe(
      'https://api.example.com/sns/oauth/instagram/callback',
    );
  });

  it('strips trailing slashes from the base', () => {
    expect(instagramRedirectUri('https://api.example.com/')).toBe(
      'https://api.example.com/sns/oauth/instagram/callback',
    );
    expect(instagramRedirectUri('https://api.example.com///')).toBe(
      'https://api.example.com/sns/oauth/instagram/callback',
    );
  });
});
