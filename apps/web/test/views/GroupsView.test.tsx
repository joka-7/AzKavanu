// @vitest-environment happy-dom
import { GroupManager, MemoryDrive, MemoryGroupFiles, MemoryStore, Repository, WebCryptoSealer, WebCryptoSigner, type TrackInput } from '@kavanu/core';
import { act, cleanup, fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AccessTokenSource } from '../../src/platform/googleAuth';
import { GoogleGroupFiles } from '../../src/platform/googleGroupFiles';
import { SyncController, type Services } from '../../src/services';
import { meetingLead, meetingNotifications, setMeetingLead } from '../../src/meetingReminders';
import { GroupsView } from '../../src/views/GroupsView';
import { ServicesContext } from '../../src/context';
import { answerConfirm, quietNotifier, renderWith, setTime, testServices, timeOf } from '../services';

const TODAY = '2026-11-12';
const daf: TrackInput = { title: 'Daf Yomi', color: '#27408b', schedule: { kind: 'fixedCycle', cycle: 'dafYomi' }, link: { provider: 'builtin' }, reminders: [], archived: false };

/** Drive connected with group access, and groups kept in memory instead of Drive. */
class ConnectedSync extends SyncController {
  override get connected(): boolean {
    return true;
  }
  override hasGroupAccess(): boolean {
    return true;
  }
}

/** A sync whose renewal, started by the very tap on an action, is still waiting on Google's window. */
class RenewingSync extends ConnectedSync {
  finishRenewal: () => void = () => {};
  private readonly pending = new Promise<void>((resolve) => (this.finishRenewal = resolve));
  override renewed(): Promise<void> {
    return this.pending;
  }
}

async function person(name: string, files: MemoryGroupFiles) {
  const store = new MemoryStore();
  const repo = new Repository(store, `dev_${name}`);
  await repo.load();
  await repo.setSetting('displayName', name);
  const groups = new GroupManager(repo, store, files, new WebCryptoSigner(store), () => TODAY, new WebCryptoSealer(store));
  return { repo, store, groups };
}

const STUDY_TAB = <GroupsView kind="study" join={null} onJoinHandled={() => {}} onMeetingJoined={() => {}} onOpenSettings={() => {}} />;
const MEETINGS_TAB = <GroupsView kind="meetings" joinedMeeting={null} meetingDraft={null} onMeetingDraftHandled={() => {}} onOpenSettings={() => {}} />;

async function show(p: Awaited<ReturnType<typeof person>>, files?: MemoryGroupFiles, tab = STUDY_TAB, notifier: Services['notifier'] = null) {
  const sync = new ConnectedSync(p.repo, p.store, null);
  sync.groups = p.groups;
  // The panel shares and lists people through the Google adapter; the in-memory files stand in for it.
  if (files) sync.groupFiles = Object.assign(files, { peopleWithAccess: async () => [] }) as unknown as GoogleGroupFiles;
  renderWith(await testServices({ repo: p.repo, sync, notifier }), tab);
}

const showMeetings = (p: Awaited<ReturnType<typeof person>>) => show(p, undefined, MEETINGS_TAB);

async function showRenewing(p: Awaited<ReturnType<typeof person>>, tab = STUDY_TAB) {
  const sync = new RenewingSync(p.repo, p.store, null);
  sync.groups = p.groups;
  renderWith(await testServices({ repo: p.repo, sync }), tab);
  return sync;
}

const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

describe('GroupsView', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('lets the owner of a limited group approve a member who is waiting', async () => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    const id = await dana.groups.createGroup({ name: 'Small', displayName: 'Dana', trackId: (await dana.repo.saveTrack(daf)).id, maxMembers: 3 });
    const eli = await person('Eli', files);
    await eli.groups.joinGroup({ fileId: dana.repo.memberships()[id]!.driveFileId, displayName: 'Eli', trackId: null });
    await dana.groups.sync();

    await show(dana);
    expect(screen.getByText('Waiting for your approval')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Approve: Eli' }));
    await settle();

    expect(screen.getByText('Eli is now a member.')).toBeTruthy();
    expect(dana.groups.groups()[0]!.members.map((m) => m.displayName)).toEqual(['Dana', 'Eli']);
  });

  it('shows the owner the number a waiting member gave, and marks it when it is on the list the owner typed', async () => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    const id = await dana.groups.createGroup({ name: 'Closed', displayName: 'Dana', trackId: (await dana.repo.saveTrack(daf)).id, approval: true });
    const eli = await person('Eli', files);
    const noa = await person('Noa', files);
    const fileId = dana.repo.memberships()[id]!.driveFileId;
    await eli.groups.joinGroup({ fileId, displayName: 'Eli', trackId: null, contact: '050-123-4567' });
    await noa.groups.joinGroup({ fileId, displayName: 'Noa', trackId: null, contact: '052-999-8888' });
    await dana.groups.sync();

    await show(dana);
    fireEvent.change(screen.getByRole('textbox', { name: 'Numbers you expect (kept on this device only)' }), { target: { value: '+972 50 123 4567\n054-000-0000' } });

    const eliRow = screen.getByText('Eli').closest('li')!;
    const noaRow = screen.getByText('Noa').closest('li')!;
    expect(eliRow.textContent).toContain('050-123-4567');
    expect(eliRow.textContent).toContain('On your list');
    expect(noaRow.textContent).toContain('052-999-8888');
    expect(noaRow.textContent).not.toContain('On your list');
  });

  it('offers Meet and Zoom start links in the new-group form', async () => {
    const dana = await person('Dana', new MemoryGroupFiles());
    await dana.repo.saveTrack(daf);
    await show(dana);
    fireEvent.click(screen.getByRole('button', { name: 'New group' }));

    expect(screen.getByRole('link', { name: /Meet/ }).getAttribute('href')).toBe('https://meet.google.com/new');
    expect(screen.getByRole('link', { name: /Zoom/ }).getAttribute('href')).toBe('https://zoom.us/start/videomeeting');
  });

  it('creates a group with a call link that members can join from, and puts it in the invitation', async () => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    await dana.repo.saveTrack(daf);
    await show(dana, files);
    fireEvent.click(screen.getByRole('button', { name: 'New group' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Group name' }), { target: { value: 'On a call' } });
    fireEvent.change(screen.getByLabelText(/Link to the group call/), { target: { value: 'https://meet.google.com/abc-defg-hij' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    await settle();

    expect(dana.groups.groups()[0]?.callLink).toBe('https://meet.google.com/abc-defg-hij');
    expect(screen.getByRole('link', { name: 'Join the call' }).getAttribute('href')).toBe('https://meet.google.com/abc-defg-hij');
    fireEvent.click(screen.getByRole('button', { name: 'Invite people' }));
    expect(decodeURIComponent(screen.getAllByRole('link', { name: 'WhatsApp' })[0]?.getAttribute('href') ?? '')).toContain('Join the call: https://meet.google.com/abc-defg-hij');
  });

  it.each([
    ['shared progress', /^Shared progress\b(?!, organizer)/, 'writer'],
    ['shared progress that only the organizer sees', /^Shared progress, organizer/, 'writer'],
    ['a shared schedule', /^Schedule only/, 'reader'],
  ])('opens a new group with %s to everyone who gets the link, unless the owner chooses otherwise', async (_name, kind, role) => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    await dana.repo.saveTrack(daf);
    await show(dana, files);
    fireEvent.click(screen.getByRole('button', { name: 'New group' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Group name' }), { target: { value: 'Morning' } });
    fireEvent.click(screen.getByRole('radio', { name: kind }));
    expect(screen.getByRole('radio', { name: /^Anyone with the link/ })).toHaveProperty('checked', true);
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    await settle();

    expect(files.access(dana.groups.groups()[0]!.driveFileId).link).toBe(role);
  });

  it('keeps a group closed when the owner chooses only the people they add', async () => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    await dana.repo.saveTrack(daf);
    await show(dana, files);
    fireEvent.click(screen.getByRole('button', { name: 'New group' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Group name' }), { target: { value: 'Morning' } });
    fireEvent.click(screen.getByRole('radio', { name: /^Shared progress\b(?!, organizer)/ }));
    fireEvent.click(screen.getByRole('radio', { name: /^Only people I add/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    await settle();

    expect(files.access(dana.groups.groups()[0]!.driveFileId).link).toBeNull();
  });

  it('leaves a closed group closed until its owner presses the button in the Invite panel and confirms', async () => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    await dana.groups.createGroup({ name: 'Morning', displayName: 'Dana', trackId: (await dana.repo.saveTrack(daf)).id, access: { kind: 'accounts', emails: [] } });
    const link = () => files.access(dana.groups.groups()[0]!.driveFileId).link;
    await show(dana, files);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Invite people' }));
    expect(screen.getByText('This group is closed, and the link alone will not open it.')).toBeTruthy();
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Open to everyone with the link' }));
    await answerConfirm(false);
    await settle();
    expect(link()).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Open to everyone with the link' }));
    await answerConfirm(true);
    await settle();
    expect(link()).toBe('writer');
    expect(screen.queryByText('This group is closed, and the link alone will not open it.')).toBeNull();
  });

  it('lets the owner change the call link from the group settings', async () => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    await dana.groups.createGroup({ name: 'Morning', displayName: 'Dana', trackId: (await dana.repo.saveTrack(daf)).id, access: { kind: 'link' } });
    await show(dana, files);

    fireEvent.click(screen.getByRole('button', { name: /^Group settings/ }));
    fireEvent.change(screen.getByLabelText(/Link to the group call/), { target: { value: 'https://zoom.us/j/123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    await settle();

    expect(dana.groups.groups()[0]?.callLink).toBe('https://zoom.us/j/123');
  });

  it('shows one panel at a time under the group actions, each button saying what it opens', async () => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    await dana.groups.createGroup({ name: 'Morning', displayName: 'Dana', trackId: (await dana.repo.saveTrack(daf)).id, access: { kind: 'link' } });
    await show(dana, files);

    fireEvent.click(screen.getByRole('button', { name: /^Group settings/ }));
    expect(screen.getByRole('button', { name: /^Group settings/ }).getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('button', { name: /^Group settings/ }).textContent).toMatch(/call link/);
    fireEvent.click(screen.getByRole('button', { name: /^Leave or delete/ }));

    expect(screen.getByRole('button', { name: /^Group settings/ }).getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByRole('button', { name: 'Delete group' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save settings' })).toBeNull();
  });

  it('creates a group that approves every member when the owner ticks the box, with no size limit', async () => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    await dana.repo.saveTrack(daf);
    await show(dana, files);
    fireEvent.click(screen.getByRole('button', { name: 'New group' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Group name' }), { target: { value: 'Closed' } });
    fireEvent.click(screen.getByRole('radio', { name: /^Shared progress\b(?!, organizer)/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'I approve each person who joins' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    await settle();

    const fileId = dana.repo.memberships()[dana.groups.groups()[0]!.id]!.driveFileId;
    expect((await dana.groups.peek(fileId)).approval).toBe(true);
  });

  it('runs an action tapped while sign-in is being renewed once the renewal is done, instead of failing', async () => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    const id = await dana.groups.createGroup({ name: 'Small', displayName: 'Dana', trackId: (await dana.repo.saveTrack(daf)).id, maxMembers: 3 });
    const eli = await person('Eli', files);
    await eli.groups.joinGroup({ fileId: dana.repo.memberships()[id]!.driveFileId, displayName: 'Eli', trackId: null });
    await dana.groups.sync();

    const sync = await showRenewing(dana);
    fireEvent.click(screen.getByRole('button', { name: 'Approve: Eli' }));
    await settle();
    expect(dana.groups.groups()[0]!.members.map((m) => m.displayName)).toEqual(['Dana']);

    await act(async () => sync.finishRenewal());
    await settle();
    expect(screen.getByText('Eli is now a member.')).toBeTruthy();
    expect(dana.groups.groups()[0]!.members.map((m) => m.displayName)).toEqual(['Dana', 'Eli']);
  });

  it('lets a member accept a group offered to them, and says the owner\'s app finishes it', async () => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    const id = await dana.groups.createGroup({ name: 'Morning', displayName: 'Dana', trackId: (await dana.repo.saveTrack(daf)).id });
    const eli = await person('Eli', files);
    await eli.groups.joinGroup({ fileId: dana.repo.memberships()[id]!.driveFileId, displayName: 'Eli', trackId: null });
    await dana.groups.sync();
    await dana.groups.offerOwnership(id, eli.repo.memberships()[id]!.memberId);
    await eli.groups.sync();

    await show(eli);
    fireEvent.click(screen.getByRole('button', { name: 'Accept ownership' }));
    await settle();

    expect(screen.getByText("Accepted. You become the owner once the owner's app has signed the handover.")).toBeTruthy();
    expect(screen.getByText("You accepted. You become the owner once the owner's app has synced and signed the handover.")).toBeTruthy();
    // The owner's app signs it on its next sync, and the member takes over on theirs.
    await dana.groups.sync();
    await eli.groups.sync();
    expect(eli.repo.memberships()[id]!.role).toBe('owner');
  });

  it('asks the owner to confirm before offering the group, and shows the offer', async () => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    const id = await dana.groups.createGroup({ name: 'Morning', displayName: 'Dana', trackId: (await dana.repo.saveTrack(daf)).id });
    const eli = await person('Eli', files);
    await eli.groups.joinGroup({ fileId: dana.repo.memberships()[id]!.driveFileId, displayName: 'Eli', trackId: null });
    await dana.groups.sync();
    await show(dana);
    fireEvent.click(screen.getByRole('button', { name: /^Leave or delete/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Hand over ownership' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'New owner' }), { target: { value: eli.repo.memberships()[id]!.memberId } });
    fireEvent.click(screen.getByRole('button', { name: 'Offer' }));
    await answerConfirm(true);
    await settle();

    expect(screen.getByText('Offered to Eli. They become the owner when they accept.')).toBeTruthy();
  });

  it.each([
    ['open to anyone with the link', { kind: 'link' } as const, 'Anyone with this link can join. Send it any way you like.', false],
    ['closed to the accounts the owner adds', undefined, 'Only people you add can open this group.', true],
  ])('shows the owner one Invite panel for a group %s', async (_name, access, explanation, asksForEmail) => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    await dana.groups.createGroup({ name: 'Morning', displayName: 'Dana', trackId: (await dana.repo.saveTrack(daf)).id, ...(access ? { access } : {}) });

    await show(dana);
    expect(screen.queryByRole('button', { name: 'People with access' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Invite people' }));
    await settle();

    expect(screen.getByText(explanation, { exact: false })).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Google account email' }) !== null).toBe(asksForEmail);
    expect(screen.getByRole('button', { name: 'Copy invite link' })).toBeTruthy();
  });

  it('sends the organizer\'s note with the invitation: in the email Drive sends and in the links to share', async () => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    await dana.groups.createGroup({ name: 'Morning', displayName: 'Dana', trackId: (await dana.repo.saveTrack(daf)).id, access: { kind: 'accounts', emails: [] } });

    await show(dana, files);
    fireEvent.click(screen.getByRole('button', { name: 'Invite people' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Note for the invitation (optional)' }), { target: { value: 'We start Sunday at 7' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Google account email' }), { target: { value: 'eli@example.org' } });
    fireEvent.submit(screen.getByRole('textbox', { name: 'Google account email' }).closest('form')!);
    await settle();

    expect(files.shares.map((x) => x.message)).toEqual([expect.stringContaining('We start Sunday at 7')]);
    const whatsapp = screen.getByRole('link', { name: 'WhatsApp' }).getAttribute('href') ?? '';
    expect(decodeURIComponent(whatsapp)).toContain('We start Sunday at 7');
  });

  it.each([
    ['open to anyone with the link', { kind: 'link' } as const, 'Open to anyone with the link'],
    ['closed to the people the owner added', { kind: 'accounts', emails: [] } as const, 'Only the people the owner added can open it'],
  ])('tells every member who can open a group that is %s', async (_name, access, line) => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    await dana.groups.createGroup({ name: 'Morning', displayName: 'Dana', trackId: (await dana.repo.saveTrack(daf)).id, access });

    await show(dana);
    expect(screen.getByText(line)).toBeTruthy();
  });

  it('lets the owner close a link group, and open it again', async () => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    await dana.groups.createGroup({ name: 'Morning', displayName: 'Dana', trackId: (await dana.repo.saveTrack(daf)).id, access: { kind: 'link' } });

    await show(dana, files);
    fireEvent.click(screen.getByRole('button', { name: /^Group settings/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Close to the link' }));
    await answerConfirm(true);
    await settle();

    expect(dana.groups.groups()[0]?.access).toBe('accounts');
    expect(screen.queryByRole('button', { name: 'Close to the link' })).toBeNull();
    expect(files.access(dana.groups.groups()[0]!.driveFileId).link).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Open to everyone with the link' }));
    await answerConfirm(true);
    await settle();
    expect(files.access(dana.groups.groups()[0]!.driveFileId).link).toBe('writer');
    expect(screen.getByRole('button', { name: 'Close to the link' })).toBeTruthy();
  });

  it.each([
    ['a number with the country code', '+972 50-123-4567', 'https://wa.me/972501234567?text=', 'sms:+972501234567?body='],
    ['no number', '', 'https://wa.me/?text=', null],
    ['an Israeli number without the country code', '050-123-4567', 'https://wa.me/972501234567?text=', 'sms:+972501234567?body='],
    ['a number too short to be real', '050123', 'https://wa.me/?text=', null],
  ])('sends the invitation to the phone number typed in: %s', async (_name, typed, whatsappStart, smsStart) => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    await dana.groups.createGroup({ name: 'Morning', displayName: 'Dana', trackId: (await dana.repo.saveTrack(daf)).id, access: { kind: 'link' } });

    await show(dana, files);
    fireEvent.click(screen.getByRole('button', { name: 'Invite people' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Send to one person or several (optional)' }), { target: { value: typed } });

    expect(screen.getByRole('link', { name: 'WhatsApp' }).getAttribute('href')).toContain(whatsappStart);
    const sms = screen.queryByRole('link', { name: 'Text message' })?.getAttribute('href') ?? null;
    expect(sms === null ? null : sms.slice(0, smsStart?.length)).toBe(smsStart);
  });

  it('lists a button per person when several numbers are typed, and names a number it cannot read', async () => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    await dana.groups.createGroup({ name: 'Morning', displayName: 'Dana', trackId: (await dana.repo.saveTrack(daf)).id, access: { kind: 'link' } });

    await show(dana, files);
    fireEvent.click(screen.getByRole('button', { name: 'Invite people' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Send to one person or several (optional)' }), { target: { value: '050-123-4567\n052-111-2222\n050123' } });

    const whatsapp = screen.getAllByRole('link', { name: /^WhatsApp \+972/ }).map((a) => a.getAttribute('href')?.slice(0, 32));
    expect(whatsapp).toEqual(['https://wa.me/972501234567?text=', 'https://wa.me/972521112222?text=']);
    expect(screen.getByRole('status').textContent).toContain('Could not read: 050123');
  });

  it('starts each Invite panel with no note or phone number left from the last one', async () => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    await dana.groups.createGroup({ name: 'Morning', displayName: 'Dana', trackId: (await dana.repo.saveTrack(daf)).id, access: { kind: 'link' } });

    await show(dana, files);
    const toggle = () => fireEvent.click(screen.getByRole('button', { name: 'Invite people' }));
    toggle();
    fireEvent.change(screen.getByRole('textbox', { name: 'Note for the invitation (optional)' }), { target: { value: 'Hi Eli' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Send to one person or several (optional)' }), { target: { value: '+972501234567' } });
    toggle();
    toggle();

    expect(screen.getByRole('textbox', { name: 'Note for the invitation (optional)' })).toHaveProperty('value', '');
    expect(screen.getByRole('textbox', { name: 'Send to one person or several (optional)' })).toHaveProperty('value', '');
  });

  it('shows a shared-progress group its week: days studied per member, the total, and a way to share it', async () => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    const track = await dana.repo.saveTrack(daf);
    const id = await dana.groups.createGroup({ name: 'Morning', displayName: 'Dana', trackId: track.id });
    await dana.repo.setDone(track.id, '2026-11-12', true);
    await dana.repo.setDone(track.id, '2026-11-11', true);
    await dana.groups.sync();

    await show(dana);

    expect(screen.getByRole('heading', { name: 'Last 7 days' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'WhatsApp' })).toBeNull();
    expect(screen.getByText('Dana: 2 days')).toBeTruthy();
    expect(screen.getByText('All members together: 2 days')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Share progress' }));
    const whatsapp = screen.getByRole('link', { name: 'WhatsApp' }).getAttribute('href') ?? '';
    expect(decodeURIComponent(whatsapp)).toContain('Morning, the last 7 days');
    expect(decodeURIComponent(whatsapp)).toContain('Dana: 2 days');
    fireEvent.click(screen.getByRole('button', { name: '30 days' }));
    expect(screen.getByText('Last 30 days')).toBeTruthy();
    expect(decodeURIComponent(screen.getByRole('link', { name: 'WhatsApp' }).getAttribute('href') ?? '')).toContain('Morning, the last 30 days');
    expect(dana.repo.memberships()[id]).toBeTruthy();
  });


  it('says in words how many of the week\'s days each member did', async () => {
    const dana = await person('Dana', new MemoryGroupFiles());
    const track = await dana.repo.saveTrack(daf);
    await dana.repo.setDone(track.id, '2026-11-12', true);
    await dana.groups.createGroup({ name: 'Morning', displayName: 'Dana', trackId: track.id });

    await show(dana);

    expect(screen.getAllByRole('columnheader').map((h) => h.textContent?.replace(/[A-Z]{7}$/, ''))).toEqual(['Member', 'Last 7 days', 'Progress']);
    expect(screen.getAllByRole('cell')[1]?.textContent).toBe('1 of 7 days done');
  });

  it('shows no weekly card for a schedule-only group, where nothing about members is shared', async () => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    await dana.groups.createGroup({ name: 'Morning', displayName: 'Dana', trackId: (await dana.repo.saveTrack(daf)).id, mode: 'schedule', access: { kind: 'link' } });

    await show(dana);

    expect(screen.queryByRole('heading', { name: 'Last 7 days' })).toBeNull();
  });

  it('lets the owner write a note for the group, and a member read it', async () => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    const id = await dana.groups.createGroup({ name: 'Morning', displayName: 'Dana', trackId: (await dana.repo.saveTrack(daf)).id });
    const eli = await person('Eli', files);
    await eli.groups.joinGroup({ fileId: dana.repo.memberships()[id]!.driveFileId, displayName: 'Eli', trackId: null });
    await dana.groups.sync();

    await show(dana);
    fireEvent.click(screen.getByRole('button', { name: /^Group settings/ }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Group note' }), { target: { value: 'Bring your own Gemara' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    await settle();
    expect(screen.getByText('Bring your own Gemara')).toBeTruthy();
    cleanup();

    await eli.groups.sync();
    await show(eli);
    expect(screen.getByText('Bring your own Gemara')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Group settings/ })).toBeNull();
  });

  it('shows a join button when the group note holds a WhatsApp group link', async () => {
    const dana = await person('Dana', new MemoryGroupFiles());
    const id = await dana.groups.createGroup({ name: 'Morning', displayName: 'Dana', trackId: (await dana.repo.saveTrack(daf)).id });
    await dana.groups.updateNote(id, 'Chat: https://chat.whatsapp.com/ABCdef123456789012');

    await show(dana);
    expect(screen.getByRole('link', { name: 'Join the WhatsApp group' }).getAttribute('href')).toBe('https://chat.whatsapp.com/ABCdef123456789012');
  });

  it('lets the owner give the group a WhatsApp link in its own field, and puts it in the invitation', async () => {
    const dana = await person('Dana', new MemoryGroupFiles());
    await dana.groups.createGroup({ name: 'Morning', displayName: 'Dana', trackId: (await dana.repo.saveTrack(daf)).id });

    await show(dana);
    fireEvent.click(screen.getByRole('button', { name: /^Group settings/ }));
    fireEvent.change(screen.getByRole('textbox', { name: 'WhatsApp group link (optional)' }), { target: { value: 'https://chat.whatsapp.com/ABCdef123456789012' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Group note' }), { target: { value: 'Bring your own Gemara' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    await settle();

    expect(screen.getByRole('link', { name: 'Join the WhatsApp group' }).getAttribute('href')).toBe('https://chat.whatsapp.com/ABCdef123456789012');
    expect(screen.getByText('Bring your own Gemara')).toBeTruthy();
    expect(screen.queryByText(/chat\.whatsapp\.com/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Invite people' }));
    const share = screen.getByRole('link', { name: 'WhatsApp' }).getAttribute('href') ?? '';
    expect(decodeURIComponent(share)).toContain('Join the WhatsApp group too: https://chat.whatsapp.com/ABCdef123456789012');
  });

  it('says a pasted address that is not a WhatsApp group link is not one', async () => {
    const dana = await person('Dana', new MemoryGroupFiles());
    await dana.groups.createGroup({ name: 'Morning', displayName: 'Dana', trackId: (await dana.repo.saveTrack(daf)).id });

    await show(dana);
    fireEvent.click(screen.getByRole('button', { name: /^Group settings/ }));
    fireEvent.change(screen.getByRole('textbox', { name: 'WhatsApp group link (optional)' }), { target: { value: 'https://example.com/join' } });

    expect(screen.getByRole('alert').textContent).toContain('not a WhatsApp group invite link');
  });

  it('offers the owner to publish a changed track, and the member to apply it', async () => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    const track = await dana.repo.saveTrack(daf);
    const id = await dana.groups.createGroup({ name: 'Morning', displayName: 'Dana', trackId: track.id });
    const eli = await person('Eli', files);
    await eli.groups.joinGroup({ fileId: dana.repo.memberships()[id]!.driveFileId, displayName: 'Eli', trackId: null });
    await dana.groups.sync();
    await dana.repo.saveTrack({ ...track, schedule: { kind: 'fixedCycle', cycle: 'dafYomi', recurrence: { type: 'weekly', daysOfWeek: [0, 2, 4] } } });

    await show(dana);
    fireEvent.click(screen.getByRole('button', { name: "Update the group's plan" }));
    await answerConfirm(true);
    await settle();
    expect(screen.getByText("The group's plan is updated. Members will be asked to apply it.")).toBeTruthy();
    cleanup();

    await eli.groups.sync();
    await show(eli);
    expect(screen.getByRole('button', { name: 'Keep mine' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Apply to my track' }));
    await settle();
    expect(screen.getByText("Your track now follows the group's plan.")).toBeTruthy();
    expect(eli.repo.track(eli.repo.memberships()[id]!.trackId!)!.schedule).toMatchObject({ recurrence: { daysOfWeek: [0, 2, 4] } });
  });

  it('tells the owner of a signed link-open group that edits to others\' entries are ignored, not that they could be changed', async () => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    await dana.groups.createGroup({ name: 'Open', displayName: 'Dana', trackId: (await dana.repo.saveTrack(daf)).id, access: { kind: 'link' } });
    await show(dana);
    expect(screen.getByText(/Entries are signed, so changes to someone else's entry are ignored/)).toBeTruthy();
    expect(screen.queryByText(/could change or delete other members' entries/)).toBeNull();
  });
});

describe('GroupsView joining a group that approves its members', () => {
  afterEach(cleanup);

  it('asks for a phone number when the group approves everyone, and keeps it for the owner', async () => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    const id = await dana.groups.createGroup({ name: 'Closed', displayName: 'Dana', trackId: (await dana.repo.saveTrack(daf)).id, approval: true });
    const fileId = dana.repo.memberships()[id]!.driveFileId;
    const ownerKey = dana.repo.memberships()[id]!.ownerKey!;
    const eli = await person('Eli', files);
    const sync = new ConnectedSync(eli.repo, eli.store, null);
    sync.groups = eli.groups;
    renderWith(await testServices({ repo: eli.repo, sync }), <GroupsView kind="study" join={{ fileId, ownerKey }} onJoinHandled={() => {}} onMeetingJoined={() => {}} onOpenSettings={() => {}} />);

    fireEvent.click(screen.getByRole('button', { name: 'Join' }));
    await settle();
    fireEvent.change(screen.getByRole('textbox', { name: 'Your phone number, so the organizer can tell it is you' }), { target: { value: '050-123-4567' } });
    fireEvent.click(screen.getByRole('button', { name: 'Join' }));

    await waitFor(async () => {
      await dana.groups.sync();
      expect(dana.groups.groups()[0]!.pending).toEqual([expect.objectContaining({ displayName: 'Eli', contact: '050-123-4567' })]);
    });
  });
});

describe('GroupsView joining from a link without the owner key', () => {
  afterEach(cleanup);

  async function openKeylessInvitation() {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    const id = await dana.groups.createGroup({ name: 'Signed', displayName: 'Dana', trackId: (await dana.repo.saveTrack(daf)).id });
    const fileId = dana.repo.memberships()[id]!.driveFileId;
    const eli = await person('Eli', files);
    const sync = new ConnectedSync(eli.repo, eli.store, null);
    sync.groups = eli.groups;
    renderWith(await testServices({ repo: eli.repo, sync }), <GroupsView kind="study" join={{ fileId }} onJoinHandled={() => {}} onMeetingJoined={() => {}} onOpenSettings={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Join' }));
    await settle();
    return eli;
  }

  it('asks first, and joins nothing when the person cancels', async () => {
    const eli = await openKeylessInvitation();

    expect(screen.getByRole('alertdialog').textContent).toContain('does not carry the group owner');
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
    await settle();

    expect(Object.keys(eli.repo.memberships())).toEqual([]);
  });

  it('joins once the person agrees', async () => {
    const eli = await openKeylessInvitation();

    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Join' }));
    await settle();

    expect(Object.keys(eli.repo.memberships())).toHaveLength(1);
  });
});

describe('GroupsView joining on a second device of the same person', () => {
  beforeEach(() => localStorage.setItem('kavanu.driveConnected', '1'));
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  const signedIn: AccessTokenSource = {
    getAccessToken: async () => 'token',
    renew: async () => 'token',
    needsRenewal: () => false,
    setAccountHint: () => {},
    preload: () => {},
    invalidate: () => {},
    signOut: async () => {},
    hasGroupAccess: () => true,
    requestGroupAccess: async () => true,
  };

  async function device(name: string, files: MemoryGroupFiles, drive: MemoryDrive) {
    const p = await person(name, files);
    const account = Object.assign(drive, { account: async () => ({ id: 'eli', email: 'eli@example.org' }) });
    const sync = new SyncController(p.repo, p.store, { auth: signedIn, drive: account, groups: p.groups, groupFiles: new GoogleGroupFiles(async () => 'unused') });
    return { ...p, sync };
  }

  it('stays the same member when the phone joined and this device has not synced since', async () => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    const id = await dana.groups.createGroup({ name: 'Morning', displayName: 'Dana', trackId: (await dana.repo.saveTrack(daf)).id });
    const { driveFileId: fileId, ownerKey } = dana.repo.memberships()[id]!;
    const elisDrive = new MemoryDrive();
    const phone = await device('Eli', files, elisDrive);
    await phone.groups.joinGroup({ fileId, displayName: 'Eli', trackId: null, ownerKey: ownerKey! });
    await phone.sync.syncNow();
    const laptop = await device('Eli-laptop', files, elisDrive);
    renderWith(await testServices({ repo: laptop.repo, sync: laptop.sync }), <GroupsView kind="study" join={{ fileId, ownerKey: ownerKey! }} onJoinHandled={() => {}} onMeetingJoined={() => {}} onOpenSettings={() => {}} />);

    fireEvent.click(screen.getByRole('button', { name: 'Join' }));
    await settle();
    await dana.groups.sync();

    expect(laptop.repo.memberships()[id]!.memberId).toBe(phone.repo.memberships()[id]!.memberId);
    expect(dana.groups.groups()[0]!.members).toHaveLength(2);
  });
});

describe('GroupsView after joining from a link', () => {
  afterEach(cleanup);

  it('hands a joined meeting to its tab, which says what was joined', async () => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    const id = await dana.groups.createMeeting({ name: 'Study evening', displayName: 'Dana', startsAt: '2026-11-20T19:30', timeZone: 'Asia/Jerusalem', durationMinutes: 90 });
    const fileId = dana.repo.memberships()[id]!.driveFileId;
    const ownerKey = dana.repo.memberships()[id]!.ownerKey!;
    const eli = await person('Eli', files);
    const onMeetingJoined = vi.fn();
    const sync = new ConnectedSync(eli.repo, eli.store, null);
    sync.groups = eli.groups;
    renderWith(await testServices({ repo: eli.repo, sync }), <GroupsView kind="study" join={{ fileId, ownerKey }} onJoinHandled={() => {}} onMeetingJoined={onMeetingJoined} onOpenSettings={() => {}} />);

    fireEvent.click(screen.getByRole('button', { name: 'Join' }));
    await settle();

    expect(onMeetingJoined).toHaveBeenCalledExactlyOnceWith(id);
    cleanup();

    await show(eli, undefined, <GroupsView kind="meetings" joinedMeeting={id} meetingDraft={null} onMeetingDraftHandled={() => {}} onOpenSettings={() => {}} />);
    expect(screen.getByText('You joined "Study evening".')).toBeTruthy();
  });
});

describe('GroupsView meetings', () => {
  afterEach(cleanup);
  const meeting = { name: 'Study evening', displayName: 'Dana', startsAt: '2026-11-20T19:30', timeZone: 'Asia/Jerusalem', durationMinutes: 90, where: 'Beit Midrash', note: 'Bring Bava Metzia' };

  it.each([
    { name: 'one time for every day', extra: {}, links: 1 },
    { name: 'a time of its own on Thursday', extra: { dayStarts: { 4: '09:00' } }, links: 2 },
  ])('shows what a repeating meeting repeats on, and gives the calendar $links link(s) for $name', async ({ extra, links }) => {
    const dana = await person('Dana', new MemoryGroupFiles());
    await dana.groups.createMeeting({ ...meeting, startsAt: '2099-11-17T19:30', recurrence: { type: 'weekly', daysOfWeek: [2, 4] }, ...extra });
    await showMeetings(dana);

    expect(screen.getByText('Tue, Thu')).toBeTruthy();
    expect(screen.getAllByRole('link', { name: /Open in Google Calendar/ })).toHaveLength(links);
  });

  it('shows a join button for a WhatsApp group link in the note, and lets the owner open WhatsApp with the invitation', async () => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    const id = await dana.groups.createMeeting({ ...meeting, note: 'Chat: https://chat.whatsapp.com/ABCdef123456789012' });
    const eli = await person('Eli', files);
    await eli.groups.joinGroup({ fileId: dana.repo.memberships()[id]!.driveFileId, displayName: 'Eli', trackId: null });

    await showMeetings(dana);
    expect(screen.getByRole('link', { name: 'Join the WhatsApp group' }).getAttribute('href')).toBe('https://chat.whatsapp.com/ABCdef123456789012');
    const share = screen.getByRole('link', { name: 'WhatsApp' }).getAttribute('href') ?? '';
    expect(share.startsWith('https://wa.me/?text=')).toBe(true);
    expect(decodeURIComponent(share)).toContain('Study evening');
    cleanup();

    await showMeetings(eli);
    expect(screen.getByRole('link', { name: 'Join the WhatsApp group' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'WhatsApp' })).toBeNull();
  });

  it('puts the organizer\'s invitation note in the WhatsApp message for a meeting', async () => {
    const dana = await person('Dana', new MemoryGroupFiles());
    await dana.groups.createMeeting(meeting);

    await showMeetings(dana);
    fireEvent.change(screen.getByRole('textbox', { name: 'Note for the invitation (optional)' }), { target: { value: 'Zoom opens at 19:25' } });

    const share = screen.getByRole('link', { name: 'WhatsApp' }).getAttribute('href') ?? '';
    expect(decodeURIComponent(share)).toContain('Zoom opens at 19:25');
    expect(decodeURIComponent(share)).toContain('Join my meeting "Study evening"');
    expect(decodeURIComponent(share)).not.toContain('study group');
  });

  it('reminds of a meeting as chosen, unless the person answered no', async () => {
    const dana = await person('Dana', new MemoryGroupFiles());
    const id = await dana.groups.createMeeting({ ...meeting, startsAt: '2099-11-17T19:30' });
    const planned = () => meetingNotifications(dana.repo, dana.groups.groups(), new Date('2099-11-16T00:00:00Z'), 14);
    await show(dana, undefined, MEETINGS_TAB, quietNotifier);
    expect(planned()).toEqual([]);

    fireEvent.change(screen.getByRole('combobox', { name: 'Remind me of the meeting' }), { target: { value: 'before' } });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'How many' }), { target: { value: '1' } });
    await settle();
    expect(meetingLead(dana.repo, id)).toEqual({ amount: 1, unit: 'minutes' });
    expect(planned()).toMatchObject([{ title: 'Study evening', fireAt: Date.parse('2099-11-17T19:29+02:00') }]);
    fireEvent.change(screen.getByRole('combobox', { name: 'Unit of time' }), { target: { value: 'hours' } });
    await settle();
    expect(planned()).toMatchObject([{ fireAt: Date.parse('2099-11-17T18:30+02:00') }]);
    expect(screen.getByRole('alert').textContent).toContain('it will not arrive');

    fireEvent.click(screen.getByRole('button', { name: 'No' }));
    await settle();
    expect(planned()).toEqual([]);
  });

  it('offers Google Calendar first in a browser, and keeps the reminder saved for the Android app without showing it', async () => {
    const dana = await person('Dana', new MemoryGroupFiles());
    const id = await dana.groups.createMeeting({ ...meeting, startsAt: '2099-11-17T19:30' });
    await setMeetingLead(dana.repo, id, { amount: 1, unit: 'hours' });
    await showMeetings(dana);

    expect(screen.getByRole('link', { name: 'Open in Google Calendar' }).className).toContain('primary');
    expect(screen.getByRole('button', { name: 'File for another calendar' }).className).not.toContain('primary');
    expect(screen.queryByRole('combobox', { name: 'Remind me of the meeting' })).toBeNull();
    expect(meetingLead(dana.repo, id)).toEqual({ amount: 1, unit: 'hours' });
  });

  it('shows no join button when the note holds no WhatsApp group link', async () => {
    const dana = await person('Dana', new MemoryGroupFiles());
    await dana.groups.createMeeting({ ...meeting, note: 'Chat: https://example.com/ABCdef123456789012' });
    await showMeetings(dana);
    expect(screen.queryByRole('link', { name: 'Join the WhatsApp group' })).toBeNull();
  });

  it('shows a meeting with its place and note, and records the answer the member taps', async () => {
    const dana = await person('Dana', new MemoryGroupFiles());
    await dana.groups.createMeeting(meeting);

    await showMeetings(dana);
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    await settle();

    expect(screen.getByRole('heading', { name: 'Study evening' })).toBeTruthy();
    expect(screen.getByText('Beit Midrash')).toBeTruthy();
    expect(screen.getByText('Bring Bava Metzia')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Yes' }).getAttribute('aria-pressed')).toBe('true');
    expect(dana.groups.groups()[0]!.members[0]!.rsvp).toBe('yes');
  });

  it.each([
    ['study groups', STUDY_TAB, ['Study groups', 'Morning']],
    ['meetings', MEETINGS_TAB, ['Meetings', 'Study evening']],
  ])('lists only %s on their tab', async (_name, tab, headings) => {
    const dana = await person('Dana', new MemoryGroupFiles());
    await dana.groups.createMeeting(meeting);
    await dana.groups.createGroup({ name: 'Morning', displayName: 'Dana', trackId: (await dana.repo.saveTrack(daf)).id });

    await show(dana, undefined, tab);

    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(headings);
  });

  it('lets the owner change the place and time of a meeting, and gives members no edit button', async () => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    const id = await dana.groups.createMeeting(meeting);
    const eli = await person('Eli', files);
    await eli.groups.joinGroup({ fileId: dana.repo.memberships()[id]!.driveFileId, displayName: 'Eli', trackId: null });

    await showMeetings(eli);
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    cleanup();

    await showMeetings(dana);
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Place, or a Zoom / Meet link'), { target: { value: 'Room 4' } });
    setTime('Starts at', '20:15');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await settle();

    expect(dana.groups.groups()[0]!.meeting).toMatchObject({ where: 'Room 4', startsAt: '2026-11-20T20:15' });
    expect(screen.getByText('Room 4')).toBeTruthy();
  });

  it('says there are no meetings yet', async () => {
    await showMeetings(await person('Dana', new MemoryGroupFiles()));

    expect(screen.getByText(/No meetings yet/)).toBeTruthy();
  });
});

describe('GroupsView meeting with several times', () => {
  afterEach(cleanup);
  it('shows a tapped yes, no or maybe at once, before the app has finished saving it', async () => {
    const dana = await person('Dana', new MemoryGroupFiles());
    await dana.groups.createMeeting({ name: 'Study evening', displayName: 'Dana', startsAt: '2026-11-20T19:30', timeZone: 'Asia/Jerusalem', durationMinutes: 90 });
    await showRenewing(dana, MEETINGS_TAB);

    fireEvent.click(screen.getByRole('button', { name: 'Maybe' }));

    expect(screen.getByRole('button', { name: 'Maybe' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('lets the organizer of a meeting that needs approval see who is waiting and approve them', async () => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    const id = await dana.groups.createMeeting({ name: 'Closed evening', displayName: 'Dana', startsAt: '2026-11-20T19:30', timeZone: 'Asia/Jerusalem', durationMinutes: 90, approval: true });
    const eli = await person('Eli', files);
    await eli.groups.joinGroup({ fileId: dana.repo.memberships()[id]!.driveFileId, displayName: 'Eli', trackId: null, contact: '050-123-4567' });
    await dana.groups.sync();

    await showMeetings(dana);

    expect(screen.getByText('050-123-4567')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Approve: Eli' }));
    await settle();
    expect(dana.groups.groups()[0]!.pending).toHaveLength(0);
  });

  const options = ['2026-11-20T19:30', '2026-11-21T20:00'];
  const poll = { name: 'Study evening', displayName: 'Dana', startsAt: options[0]!, timeZone: 'Asia/Jerusalem', durationMinutes: 90, options };

  it('creates a meeting that approves every member when the owner ticks the box', async () => {
    const dana = await person('Dana', new MemoryGroupFiles());
    await showMeetings(dana);
    fireEvent.click(screen.getByRole('button', { name: 'New meeting' }));
    fireEvent.change(screen.getByLabelText('Meeting name'), { target: { value: 'Closed evening' } });
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-11-20' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'I approve each person who joins' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    await settle();

    const fileId = dana.groups.groups()[0]!.driveFileId;
    expect((await dana.groups.peek(fileId)).approval).toBe(true);
  });

  it('creates a meeting that repeats on chosen weekdays, with its own time on one of them', async () => {
    const dana = await person('Dana', new MemoryGroupFiles());
    await showMeetings(dana);

    fireEvent.click(screen.getByRole('button', { name: 'New meeting' }));
    fireEvent.change(screen.getByLabelText('Meeting name'), { target: { value: 'Weekly study' } });
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-11-17' } });
    fireEvent.click(screen.getByRole('button', { name: 'Every week' }));
    fireEvent.click(screen.getByRole('button', { name: 'Thu' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'A different time on some days' }));
    setTime('Thu', '09:00');
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    await settle();

    expect(dana.groups.groups()[0]!.meeting).toMatchObject({
      startsAt: '2026-11-17T19:00',
      recurrence: { type: 'weekly', daysOfWeek: [2, 4] },
      dayStarts: { 4: '09:00' },
    });
  });

  it.each([
    { name: 'every week', preset: 'Every week', pressed: 'Thu', expected: { type: 'weekly', daysOfWeek: [4] } },
    { name: 'every month', preset: 'Every month', pressed: '19', expected: { type: 'monthly', daysOfMonth: [19], calendar: 'gregorian' } },
  ])('starts $name on the day of the date that was typed', async ({ preset, pressed, expected }) => {
    const dana = await person('Dana', new MemoryGroupFiles());
    await showMeetings(dana);

    fireEvent.click(screen.getByRole('button', { name: 'New meeting' }));
    fireEvent.change(screen.getByLabelText('Meeting name'), { target: { value: 'Study' } });
    // 2026-11-19 is a Thursday.
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-11-19' } });
    fireEvent.click(screen.getByRole('button', { name: preset }));

    expect(screen.getByRole('button', { name: pressed }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    await settle();
    expect(dana.groups.groups()[0]!.meeting?.recurrence).toEqual(expected);
  });

  it('starts a repeating meeting on the first chosen day on or after the date typed', async () => {
    const dana = await person('Dana', new MemoryGroupFiles());
    await showMeetings(dana);

    fireEvent.click(screen.getByRole('button', { name: 'New meeting' }));
    fireEvent.change(screen.getByLabelText('Meeting name'), { target: { value: 'Weekly study' } });
    // 2026-11-18 is a Wednesday and the meeting is on Tuesdays.
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-11-18' } });
    fireEvent.click(screen.getByRole('button', { name: 'Every week' }));
    fireEvent.click(screen.getByRole('button', { name: 'Wed' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    await settle();

    expect(dana.groups.groups()[0]!.meeting?.startsAt).toBe('2026-11-24T19:00');
  });

  it('offers links that open Google Meet and Zoom to start a call whose address is then pasted in', async () => {
    const dana = await person('Dana', new MemoryGroupFiles());
    await showMeetings(dana);

    fireEvent.click(screen.getByRole('button', { name: 'New meeting' }));

    expect(screen.getByRole('link', { name: 'Start a Google Meet call' }).getAttribute('href')).toBe('https://meet.google.com/new');
    expect(screen.getByRole('link', { name: 'Start a Zoom meeting' }).getAttribute('href')).toBe('https://zoom.us/start/videomeeting');
  });

  it('creates a poll from the form: the owner suggests two times and none is chosen yet', async () => {
    const dana = await person('Dana', new MemoryGroupFiles());
    await showMeetings(dana);

    fireEvent.click(screen.getByRole('button', { name: 'New meeting' }));
    fireEvent.change(screen.getByLabelText('Meeting name'), { target: { value: 'Study evening' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Suggest several times and let everyone vote' }));
    fireEvent.change(screen.getByLabelText('Date, Time 1'), { target: { value: '2026-11-20' } });
    fireEvent.change(screen.getByLabelText('Date, Time 2'), { target: { value: '2026-11-21' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    await settle();

    const meeting = dana.groups.groups()[0]!.meeting!;
    expect(meeting.options!.map((o) => o.startsAt)).toEqual(['2026-11-20T19:00', '2026-11-21T19:00']);
    expect(meeting.chosen).toBeUndefined();
    expect(screen.getByText(/The time has not been chosen yet/)).toBeTruthy();
  });

  it('records the vote a member taps on a time', async () => {
    const dana = await person('Dana', new MemoryGroupFiles());
    await dana.groups.createMeeting(poll);

    await showMeetings(dana);
    fireEvent.click(screen.getAllByRole('button', { name: 'Maybe' })[1]!);
    await settle();

    const optionId = dana.groups.groups()[0]!.meeting!.options![1]!.id;
    expect(dana.groups.groups()[0]!.members[0]!.votes).toEqual({ [optionId]: 'maybe' });
    expect(screen.getAllByRole('button', { name: 'Maybe' })[1]!.getAttribute('aria-pressed')).toBe('true');
  });

  describe('while the time is still being chosen', () => {
    async function pollWithEli() {
      const files = new MemoryGroupFiles();
      const dana = await person('Dana', files);
      const id = await dana.groups.createMeeting(poll);
      const eli = await person('Eli', files);
      await eli.groups.joinGroup({ fileId: dana.repo.memberships()[id]!.driveFileId, displayName: 'Eli', trackId: null });
      await dana.groups.sync();
      return { dana, eli, id };
    }

    it('shows the organizer who joined, and who has not chosen any time yet', async () => {
      const { dana } = await pollWithEli();

      await showMeetings(dana);

      const list = screen.getByRole('list', { name: 'Who joined' });
      expect(list.textContent).toContain('Eli');
      expect(list.textContent).toContain('Joined, no times chosen yet');
    });

    it('lets a member finish with or without choosing, and come back to change the answers', async () => {
      const { eli } = await pollWithEli();
      await showMeetings(eli);

      fireEvent.click(screen.getByRole('button', { name: 'Done' }));

      expect(screen.getByText(/You have not chosen times yet/)).toBeTruthy();
      expect(screen.queryAllByRole('button', { name: 'Yes' })).toHaveLength(0);
      fireEvent.click(screen.getByRole('button', { name: 'Change my answers' }));
      expect(screen.getAllByRole('button', { name: 'Yes' })).toHaveLength(2);
    });

    /** Each time's answers as "Yes (2)Dana, Eli", in the order shown. */
    const answers = () => [...document.querySelectorAll('.votes')].map((dl) => [...dl.children].map((row) => row.textContent));

    it('shows under each time who answered what, to the organizer and to a member who finished', async () => {
      const { dana, eli, id } = await pollWithEli();
      await eli.groups.setVote(id, 'o1', 'yes');
      await eli.groups.setVote(id, 'o2', 'no');
      await dana.groups.setVote(id, 'o1', 'yes');
      await dana.groups.sync();
      await eli.groups.sync();

      await showMeetings(dana);
      expect(answers()).toEqual([['✓ Yes (2)Dana, Eli'], ['✗ No (1)Eli']]);
      cleanup();

      await showMeetings(eli);
      expect(screen.queryAllByRole('button', { name: 'Yes' })).toHaveLength(0);
      expect(within(screen.getByRole('list', { name: 'What everyone answered' })).getAllByRole('listitem')).toHaveLength(2);
      expect(answers()).toEqual([['✓ Yes (2)Eli, Dana'], ['✗ No (1)Eli']]);
    });

    it('keeps every answer when several are tapped quickly, the last one for a time tapped twice', async () => {
      const { eli, id } = await pollWithEli();
      await showMeetings(eli);
      const tap = (time: number, answer: string) => fireEvent.click(screen.getAllByRole('button', { name: answer })[time]!);

      tap(0, 'Yes');
      tap(1, 'No');
      tap(1, 'Maybe');
      await settle();
      await settle();

      const me = eli.groups.groups().find((g) => g.id === id)!.members.find((m) => m.isMe)!;
      expect(me.votes).toEqual({ o1: 'yes', o2: 'maybe' });
    });

    it('shows a tapped answer at once, before the app has finished saving it', async () => {
      const dana = await person('Dana', new MemoryGroupFiles());
      await dana.groups.createMeeting(poll);
      await showRenewing(dana, MEETINGS_TAB);

      fireEvent.click(screen.getAllByRole('button', { name: 'Yes' })[0]!);

      expect(screen.getAllByRole('button', { name: 'Yes' })[0]!.getAttribute('aria-pressed')).toBe('true');
    });
  });

  it('lets the owner choose a time, after which the meeting asks for yes, no or maybe', async () => {
    const dana = await person('Dana', new MemoryGroupFiles());
    await dana.groups.createMeeting(poll);

    await showMeetings(dana);
    fireEvent.click(screen.getAllByRole('button', { name: 'Choose this time' })[1]!);
    await answerConfirm(true);
    await settle();

    expect(dana.groups.groups()[0]!.meeting).toMatchObject({ startsAt: options[1], chosen: 'o2' });
    expect(screen.queryByText(/The time has not been chosen yet/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Choose this time' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Yes' })).toBeTruthy();
  });

  it('does not choose a time when the owner declines the confirmation', async () => {
    const dana = await person('Dana', new MemoryGroupFiles());
    await dana.groups.createMeeting(poll);

    await showMeetings(dana);
    fireEvent.click(screen.getAllByRole('button', { name: 'Choose this time' })[0]!);
    await answerConfirm(false);
    await settle();

    expect(dana.groups.groups()[0]!.meeting!.chosen).toBeUndefined();
  });

  it('gives members no button to choose a time', async () => {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    const id = await dana.groups.createMeeting(poll);
    const eli = await person('Eli', files);
    await eli.groups.joinGroup({ fileId: dana.repo.memberships()[id]!.driveFileId, displayName: 'Eli', trackId: null });

    await showMeetings(eli);

    expect(screen.queryByRole('button', { name: 'Choose this time' })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Yes' })).toHaveLength(2);
  });
});

describe('GroupsView meeting link', () => {
  const zone = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = 'Asia/Jerusalem';
  });
  afterAll(() => {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  });
  afterEach(cleanup);
  // 19:30 in London on a winter day is 21:30 in Jerusalem.
  const draft = { name: 'Study evening', startsAt: '2026-11-20T19:30', timeZone: 'Europe/London', durationMinutes: 90 };

  async function showDraft(onHandled: () => void = () => {}) {
    const dana = await person('Dana', new MemoryGroupFiles());
    const sync = new ConnectedSync(dana.repo, dana.store, null);
    sync.groups = dana.groups;
    renderWith(
      await testServices({ repo: dana.repo, sync }),
      <GroupsView kind="meetings" joinedMeeting={null} meetingDraft={draft} onMeetingDraftHandled={onHandled} onOpenSettings={() => {}} />,
    );
    return dana;
  }

  it('opens the new-meeting form filled in with the draft in this device\'s zone, and creates nothing yet', async () => {
    const dana = await showDraft();

    expect(screen.getByLabelText<HTMLInputElement>('Meeting name').value).toBe('Study evening');
    expect(screen.getByLabelText<HTMLInputElement>('Date').value).toBe('2026-11-20');
    expect(timeOf('Starts at')).toBe('21:30');
    expect(screen.getByRole<HTMLInputElement>('spinbutton', { name: /Length/ }).value).toBe('90');
    expect(screen.getByText('Times are in Asia/Jerusalem.')).toBeTruthy();
    expect(screen.getByText('Filled in from the link you opened. Check the time before you create the meeting.')).toBeTruthy();
    expect(dana.groups.groups()).toHaveLength(0);
  });

  it('creates the meeting only when Create is tapped, at the time the form shows, then lets the draft go', async () => {
    const onHandled = vi.fn();
    const dana = await showDraft(onHandled);

    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    await settle();

    expect(dana.groups.groups()[0]!.meeting).toMatchObject({ startsAt: '2026-11-20T21:30', timeZone: 'Asia/Jerusalem', durationMinutes: 90 });
    expect(onHandled).toHaveBeenCalledOnce();
  });

  it('puts the draft\'s time in the first row when the person suggests several times', async () => {
    await showDraft();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Suggest several times and let everyone vote' }));

    expect(screen.getByLabelText<HTMLInputElement>('Date, Time 1').value).toBe('2026-11-20');
    expect(timeOf('Starts at, Time 1')).toBe('21:30');
  });

  it('lets the draft go, creating nothing, when the person cancels', async () => {
    const onHandled = vi.fn();
    const dana = await showDraft(onHandled);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onHandled).toHaveBeenCalledOnce();
    expect(dana.groups.groups()).toHaveLength(0);
  });

  it('replaces the form with the new values when a second link arrives while it is open', async () => {
    const dana = await person('Dana', new MemoryGroupFiles());
    const sync = new ConnectedSync(dana.repo, dana.store, null);
    sync.groups = dana.groups;
    const services = await testServices({ repo: dana.repo, sync });
    const view = (d: typeof draft) => (
      <ServicesContext.Provider value={services}>
        <GroupsView kind="meetings" joinedMeeting={null} meetingDraft={d} onMeetingDraftHandled={() => {}} onOpenSettings={() => {}} />
      </ServicesContext.Provider>
    );
    const { rerender } = render(view(draft));

    rerender(view({ ...draft, name: 'Another evening', durationMinutes: 45 }));

    expect(screen.getByLabelText<HTMLInputElement>('Meeting name').value).toBe('Another evening');
    expect(screen.getByRole<HTMLInputElement>('spinbutton', { name: /Length/ }).value).toBe('45');
  });

  it('tells a person who has not connected Drive that a meeting is waiting', async () => {
    const dana = await person('Dana', new MemoryGroupFiles());
    const sync = new SyncController(dana.repo, dana.store, null);
    sync.groups = dana.groups;
    renderWith(
      await testServices({ repo: dana.repo, sync }),
      <GroupsView kind="meetings" joinedMeeting={null} meetingDraft={draft} onMeetingDraftHandled={() => {}} onOpenSettings={() => {}} />,
    );

    expect(screen.getByText('A meeting that came with a link is waiting: connect Google Drive to create it.')).toBeTruthy();
  });
});

describe('GroupsView owner-only groups', () => {
  afterEach(cleanup);

  async function pair() {
    const files = new MemoryGroupFiles();
    const dana = await person('Dana', files);
    const id = await dana.groups.createGroup({ name: 'Morning', displayName: 'Dana', trackId: (await dana.repo.saveTrack(daf)).id, visibility: 'owner-only' });
    const eli = await person('Eli', files);
    await eli.groups.joinGroup({ fileId: dana.repo.memberships()[id]!.driveFileId, displayName: 'Eli', trackId: null, ownerKey: dana.repo.memberships()[id]!.ownerKey as string });
    await dana.groups.sync();
    await eli.groups.sync();
    return { dana, eli };
  }

  it('shows the organizer every member and says only this device can read them', async () => {
    const { dana } = await pair();
    await show(dana);
    expect(screen.getByText('Eli')).toBeTruthy();
    expect(screen.getByText('2 members')).toBeTruthy();
    expect(screen.getByText("Only this device can read your members' data. If you lose it, that data is gone.")).toBeTruthy();
  });

  it('shows a member only themselves, but how many are in the group', async () => {
    const { eli } = await pair();
    await show(eli);
    expect(screen.queryByText('Dana')).toBeNull();
    expect(screen.getByText('2 members')).toBeTruthy();
    expect(screen.getByText('Only the organizer sees the members. You see only yourself.')).toBeTruthy();
  });
});

describe('GroupsView making the group\'s track', () => {
  afterEach(cleanup);
  const submitForm = () => act(async () => void fireEvent.submit(screen.getByRole('dialog').querySelector('form') as HTMLFormElement));
  const makePsalms = async () => {
    fireEvent.change(screen.getByRole('searchbox', { name: 'What do you want to study?' }), { target: { value: 'psalms' } });
    fireEvent.click(screen.getByRole('button', { name: /Psalms · Tanakh/ }));
    await submitForm();
  };

  it('returns to the group form with the new track chosen and what was typed kept', async () => {
    const dana = await person('Dana', new MemoryGroupFiles());
    await dana.repo.saveTrack(daf);
    await show(dana);
    fireEvent.click(screen.getByRole('button', { name: 'New group' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Group name' }), { target: { value: 'Evening Psalms' } });

    fireEvent.change(screen.getByRole('combobox', { name: 'Track to study together' }), { target: { value: '__new__' } });
    await settle();
    await makePsalms();

    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Group name' }).value).toBe('Evening Psalms');
    const chosen = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Track to study together' });
    expect(chosen.selectedOptions[0]?.textContent).toBe('Psalms');
    expect(dana.repo.tracks().map((x) => x.title).sort()).toEqual(['Daf Yomi', 'Psalms']);
  });

  it('returns to the group form unchanged when the new track is cancelled', async () => {
    const dana = await person('Dana', new MemoryGroupFiles());
    await dana.repo.saveTrack(daf);
    await show(dana);
    fireEvent.click(screen.getByRole('button', { name: 'New group' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Group name' }), { target: { value: 'Evening' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Track to study together' }), { target: { value: '__new__' } });
    await settle();
    fireEvent.click(within(screen.getByRole('dialog', { name: 'New track' })).getByRole('button', { name: 'Close' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Group name' }).value).toBe('Evening');
    expect(screen.getByRole<HTMLSelectElement>('combobox', { name: 'Track to study together' }).selectedOptions[0]?.textContent).toBe('Daf Yomi');
  });

  it('offers to make the first track instead of a dead end when there are none', async () => {
    const dana = await person('Dana', new MemoryGroupFiles());
    await show(dana);
    fireEvent.click(screen.getByRole('button', { name: 'New group' }));
    fireEvent.click(screen.getByRole('button', { name: 'New track…' }));
    await settle();
    await makePsalms();

    expect(screen.getByRole<HTMLSelectElement>('combobox', { name: 'Track to study together' }).selectedOptions[0]?.textContent).toBe('Psalms');
  });
});
