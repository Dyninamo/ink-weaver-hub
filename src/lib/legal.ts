/** Legal links, the sign-up line, the objection row and the Ghillie consent, in one place.
 *  The same text as the phone's FishingDiary/src/lib/legal.ts: change both together. */
export const LEGAL = {
  privacyUrl: 'https://itscatching.fish/privacy',
  termsUrl: 'https://itscatching.fish/terms',
  supportUrl: 'https://itscatching.fish/support',
  deleteAccountUrl: 'https://itscatching.fish/delete-account',
  supportEmail: 'support@itscatching.fish',
} as const;

/** The version of the terms and privacy policy shown at sign-up ("Test version 1" on both pages). */
export const LEGAL_VERSION = 'test-1';

export const SIGN_UP_CONSENT = {
  text: 'By creating an account you confirm you are 18 or over and agree to the Terms of use and Privacy policy.',
  links: [
    { label: 'Terms of use', url: LEGAL.termsUrl },
    { label: 'Privacy policy', url: LEGAL.privacyUrl },
  ],
  sharing: 'What you catch, and where, helps build the advice and venue maps for everyone, without your name. You can object to this in Settings, About and legal.',
} as const;

export interface AboutLink { key: 'privacy' | 'terms' | 'support' | 'delete'; title: string; hint: string; url: string }

export function aboutLinks(): AboutLink[] {
  return [
    { key: 'privacy', title: 'Privacy policy', hint: 'What we collect and why, and your rights.', url: LEGAL.privacyUrl },
    { key: 'terms', title: 'Terms of use', hint: 'The agreement for using It\'s Catching.', url: LEGAL.termsUrl },
    { key: 'support', title: 'Contact support', hint: LEGAL.supportEmail, url: `mailto:${LEGAL.supportEmail}` },
    { key: 'delete', title: 'Delete my account', hint: 'Opens the page where you delete it.', url: '/delete-account' },
  ];
}

export const OBJECTION = {
  rowTitle: 'Object to sharing my catches',
  rowHint: 'Keep your catches out of the shared advice and venue maps.',
  confirmTitle: 'Object to sharing your catches?',
  confirmBody:
    "The advice and venue maps everyone uses are built partly from anglers' catches, without names. " +
    'If you object, all your sessions, earlier ones included, are taken out of them at the next nightly update, ' +
    "and while they are out you will not see other anglers' catch points on the venue maps. " +
    'Your diary and your advice are unchanged. You can withdraw the objection here at any time.',
  objectedTitle: (at: string | null): string => {
    if (!at) return 'You have objected to sharing your catches';
    const d = new Date(at);
    if (Number.isNaN(d.getTime())) return 'You have objected to sharing your catches';
    return `You objected to sharing your catches on ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`;
  },
  withdrawHint: 'Tap to withdraw it; your sessions are shared again from the next nightly update.',
  pointsHidden: "Other anglers' catch points are hidden while you object to sharing your catches.",
} as const;

/** Privacy policy section 11: asked once, before the first Ghillie question. */
export const GHILLIE_CONSENT = {
  version: 'ai-1',
  title: 'Before you ask the Ghillie',
  body:
    'Your question, with the venue and the conditions it is about, is sent to Anthropic (Claude) to be answered, ' +
    'and some advice text is written by Google (Gemini). Your name and email address are not sent to either. ' +
    'We keep your questions and the answers so that you have a history. ' +
    'Please do not put personal or confidential information about you or anyone else in a question.',
  agree: 'Agree and ask',
  decline: 'Not now',
  policyLink: 'How we handle this (privacy policy)',
  off: "The Ghillie's written answer needs your agreement first.",
  offButton: 'Read and agree',
} as const;
