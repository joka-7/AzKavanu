import { describe, expect, it } from 'vitest';
import { getCurriculum, parseTrackProposal, trackFromProposal, trackProposalPrompt, trackSchema, TrackProposalError, MAX_TRACK_REQUEST_LENGTH } from '../src/index';

const TODAY = '2026-12-25';
const steps = { kind: 'steps', steps: [{ title: 'Variables', url: 'https://docs.python.org/3/tutorial/' }, { title: 'Loops' }] };
const base = { title: 'Python', study: steps, when: { type: 'perWeek', times: 3 } };
const reply = (patch: object = {}) => JSON.stringify({ ...base, ...patch });
const track = (patch: object = {}) => trackFromProposal(parseTrackProposal(reply(patch)), { today: TODAY, color: '#3f4eb5' });

describe('trackProposalPrompt', () => {
  it('holds the request, today, the language and every section name the app knows', () => {
    const prompt = trackProposalPrompt('  Python, 3 times a week ', { today: TODAY, locale: 'he' });

    expect(prompt).toContain('"""\nPython, 3 times a week\n"""');
    expect(prompt).toContain(TODAY);
    expect(prompt).toContain('Hebrew');
    expect(prompt).toContain(getCurriculum('talmud')!.sections.at(-1)!.name);
  });

  it('cuts a very long request, and stays small enough for a free plan', () => {
    const prompt = trackProposalPrompt('x'.repeat(5000), { today: TODAY, locale: 'en' });

    expect(prompt).not.toContain('x'.repeat(MAX_TRACK_REQUEST_LENGTH + 1));
    expect(prompt.length).toBeLessThan(10_000);
  });
});

describe('parseTrackProposal', () => {
  it.each([
    ['bare', reply()],
    ['in a code fence', `\`\`\`json\n${reply()}\n\`\`\``],
    ['with words and braces around it', `Here is a {simple} plan: ${reply({ title: 'Python' })} Enjoy {it}!`],
  ])('reads a reply that is %s', (_name, text) => {
    expect(parseTrackProposal(text).title).toBe('Python');
  });

  it('reads a title that holds braces and quotes', () => {
    expect(parseTrackProposal(reply({ title: 'C {"a"} }' })).title).toBe('C {"a"} }');
  });

  it.each([
    ['no JSON', 'Sorry, I cannot help with that.'],
    ['a reply that was cut off', reply().slice(0, -20)],
    ['no title', reply({ title: ' ' })],
    ['an unknown kind of study', reply({ study: { kind: 'movie' } })],
    ['a cycle that does not exist', reply({ study: { kind: 'cycle', cycle: 'dafMonthly' } })],
    ['a section that does not exist', reply({ study: { kind: 'text', text: 'talmud', section: 'Nowhere' } })],
    ['no steps', reply({ study: { kind: 'steps', steps: [] } })],
    ['a weekday that does not exist', reply({ when: { type: 'weekly', days: [7] } })],
    ['an endless reply', `${reply()}${' '.repeat(200_001)}`],
  ])('refuses %s', (_name, text) => {
    expect(() => parseTrackProposal(text)).toThrow(TrackProposalError);
  });

  it.each(['javascript:alert(1)', 'data:text/html,x', 'not a link', `https://example.com/${'a'.repeat(3000)}`])('keeps a step but drops its unusable link %s', (url) => {
    const { study } = parseTrackProposal(reply({ study: { kind: 'steps', steps: [{ title: 'One', url }] } }));

    expect(study).toEqual({ kind: 'steps', steps: [{ title: 'One', url: undefined }] });
  });

  it('drops optional values that make no sense and shortens a long title', () => {
    const proposal = parseTrackProposal(reply({ title: 'a'.repeat(300), minutes: 'half an hour', time: '25:00', startDate: '2026-13-40', perSession: 0 }));

    expect(proposal).toMatchObject({ minutes: undefined, time: undefined, startDate: undefined, perSession: undefined });
    expect(proposal.title).toHaveLength(120);
  });
});

describe('trackFromProposal', () => {
  it('makes a session per step, with its link', () => {
    expect(track({ minutes: 30, time: '20:30' })).toMatchObject({
      title: 'Python',
      schedule: { kind: 'sequential', curriculum: 'custom', startDate: TODAY, totalUnits: 2, unitsPerSession: 1, recurrence: { type: 'flexible', times: 3, per: 'week' } },
      steps: [{ title: 'Variables', url: 'https://docs.python.org/3/tutorial/' }, { title: 'Loops' }],
      link: { provider: 'none' },
      sessionMinutes: 30,
      time: { start: '20:30' },
    });
  });

  it('walks one section of a text with the app’s own links', () => {
    const berakhot = getCurriculum('talmud')!.sections[0]!;

    expect(track({ study: { kind: 'text', text: 'talmud', section: berakhot.name.toUpperCase() }, perSession: 2 })).toMatchObject({
      schedule: { curriculum: 'talmud', startUnit: berakhot.start, totalUnits: berakhot.start + berakhot.count - 1, unitsPerSession: 2 },
      link: { provider: 'builtin' },
    });
  });

  it.each([
    [{ type: 'daily' }, { type: 'daily' }],
    [{ type: 'weekly', days: [4, 0, 4] }, { type: 'weekly', daysOfWeek: [0, 4] }],
    [{ type: 'weekly', days: [0, 1, 2, 3, 4, 5, 6] }, { type: 'daily' }],
    [{ type: 'monthly', days: [15, 1] }, { type: 'monthly', daysOfMonth: [1, 15], calendar: 'gregorian' }],
    [{ type: 'perMonth', times: 2 }, { type: 'flexible', times: 2, per: 'month' }],
  ])('turns %j into a repeat', (when, recurrence) => {
    expect(track({ when, study: { kind: 'habit' } }).schedule).toEqual({ kind: 'freeform', startDate: TODAY, recurrence });
  });

  it('keeps an exam date only where there is a number of units to finish', () => {
    const exam = { finishBy: '2027-02-01', exam: true };

    expect(track({ ...exam, study: { kind: 'units', unit: 'page', total: 90 } }).goal).toEqual({ date: '2027-02-01', kind: 'exam' });
    expect(track({ ...exam, study: { kind: 'habit' } }).goal).toBeUndefined();
  });

  it.each([steps, { kind: 'cycle', cycle: 'dafYomi' }, { kind: 'text', text: 'rambam' }, { kind: 'units', unit: 'page' }, { kind: 'habit' }])('gives a track that can be saved: %j', (study) => {
    const made = track({ study, links: [{ label: 'Course', url: 'https://example.com' }, { label: 'Bad', url: 'ftp://x' }] });

    expect(made.extraLinks).toEqual([{ label: 'Course', urlTemplate: 'https://example.com/' }]);
    expect(trackSchema.safeParse({ ...made, id: 't', deleted: false, hlc: '000000000000001-00000-d' }).success).toBe(true);
  });
});
