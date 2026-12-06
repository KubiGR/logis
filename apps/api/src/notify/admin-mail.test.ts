import { describe, expect, it } from 'vitest';
import { approvedMail, digestMail, feedbackMail, newUserMail } from './admin-mail';

const SITE = 'https://logis.example.com';

describe('newUserMail', () => {
  it('says who is waiting, with a link to approve them', () => {
    const mail = newUserMail('ana@example.com', SITE);
    expect(mail.subject).toBe('Logis: ana@example.com is waiting for approval');
    expect(mail.text).toContain('ana@example.com signed in');
    expect(mail.text).toContain(`${SITE}/settings?tab=users`);
  });
});

describe('approvedMail', () => {
  it('tells someone they are in, with a link to the site', () => {
    const mail = approvedMail(SITE);
    expect(mail.subject).toContain('You’re in');
    expect(mail.text).toContain(SITE);
  });
});

describe('digestMail', () => {
  it('is nothing when there is nothing to do', () => {
    expect(digestMail({ waiting: [], unlinked: 0, outside: 0 }, SITE)).toBeNull();
  });

  it('lists what is left, each with a link to where it is done', () => {
    const mail = digestMail(
      { waiting: ['ana@example.com', 'bo@example.com'], unlinked: 5, outside: 1 },
      SITE,
    );
    expect(mail?.subject).toBe(
      'Logis: 2 waiting for approval, 5 detachment names to link, 1 detachment outside its faction',
    );
    expect(mail?.text).toContain('- ana@example.com');
    expect(mail?.text).toContain(`${SITE}/settings?tab=users`);
    expect(mail?.text).toContain(`${SITE}/settings?tab=detachments`);
    expect(mail?.text).toContain(`${SITE}/settings?tab=detachments&faction=all&section=outside`);
  });

  it('leaves out what is done', () => {
    const mail = digestMail({ waiting: [], unlinked: 1, outside: 0 }, SITE);
    expect(mail?.subject).toBe('Logis: 1 detachment name to link');
    expect(mail?.text).not.toContain('tab=users');
  });
});

describe('feedbackMail', () => {
  const report = {
    id: 7,
    kind: 'bug' as const,
    message: 'Rounds tab shows round 5 twice\nOn WCW.',
    page: '/events/e1?tab=rounds',
    username: 'ana@example.com',
    createdAt: '2026-12-06T10:00:00.000Z',
    doneAt: null,
  };

  it('says what was reported, by whom and where, with links to the page and the reports', () => {
    const mail = feedbackMail(report, SITE);
    expect(mail.subject).toBe('Logis bug from ana@example.com: Rounds tab shows round 5 twice');
    expect(mail.text).toContain('Rounds tab shows round 5 twice\nOn WCW.');
    expect(mail.text).toContain(`${SITE}/events/e1?tab=rounds`);
    expect(mail.text).toContain(`${SITE}/settings?tab=feedback`);
  });

  it('names an idea from someone unknown, and shortens a long first line', () => {
    const mail = feedbackMail(
      { ...report, kind: 'improvement', username: null, page: '', message: 'x'.repeat(100) },
      SITE,
    );
    expect(mail.subject).toBe(`Logis idea: ${'x'.repeat(59)}…`);
    expect(mail.text).not.toContain('Page:');
  });

  it('keeps a carriage return out of the subject', () => {
    const mail = feedbackMail({ ...report, message: 'First\rSecond' }, SITE);
    expect(mail.subject).toBe('Logis bug from ana@example.com: First');
  });
});
