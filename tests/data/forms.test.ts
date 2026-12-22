import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KeptForm } from '../../src/data/forms';
import { FakeStorage } from './storage';

/** A start of the app: nothing is remembered but what the phone has. */
async function start() {
  vi.resetModules();
  return import('../../src/data/forms');
}
const cocoa: Omit<KeptForm, 'at'> = {
  id: 'cocoa', name: 'Cocoa', another: true,
  typed: { mine: { name: 'Cocoa', price: 3.99, amount: null }, before: {}, fromName: null, dotted: '' },
};
let account = '';
let count = 0;

beforeEach(() => {
  vi.stubGlobal('localStorage', new FakeStorage());
  account = `account-${count += 1}`;
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('an open ingredient form', () => {
  it('is there at the next start, newest first, and known at once after that', async () => {
    const first = await start();
    expect(await first.keepForm(account, cocoa)).toBe(true);
    await first.keepForm(account, { ...cocoa, id: 'mel', name: 'Mel', recipe: 'lemon' });
    expect(first.knownForm(account, 'cocoa')?.typed).toEqual(cocoa.typed);
    const next = await start();
    expect(next.knownForm(account, 'cocoa')).toBeUndefined();
    const { found, damaged } = await next.readForms(account);
    expect(found.map(({ name, recipe }) => [name, recipe])).toEqual([['Mel', 'lemon'], ['Cocoa', undefined]]);
    expect(damaged).toBe(0);
    expect(next.knownForm(account, 'cocoa')).toEqual({ ...cocoa, at: expect.any(String) });
  });

  it('survives a killed browser that had not written localStorage yet', async () => {
    const first = await start();
    await first.keepForm(account, cocoa);
    await first.readForms(account);
    vi.stubGlobal('localStorage', new FakeStorage());
    expect((await (await start()).readForms(account)).found).toMatchObject([cocoa]);
  });

  it('does not come back once it is saved or closed', async () => {
    const first = await start();
    await first.keepForm(account, cocoa);
    await first.dropForm(account, 'cocoa');
    expect(first.knownForm(account, 'cocoa')).toBeUndefined();
    expect((await first.readForms(account)).found).toEqual([]);
    expect((await (await start()).readForms(account)).found).toEqual([]);
  });

  it('that is closed while it is being read stays closed', async () => {
    const first = await start();
    await first.keepForm(account, cocoa);
    const next = await start();
    await next.readForms(account);
    const reading = next.readForms(account);
    await next.dropForm(account, 'cocoa');
    expect((await reading).found).toEqual([]);
  });

  it('leaves nothing behind when nothing was kept', async () => {
    const forms = await start();
    await forms.dropForm(account, 'cocoa');
    expect(JSON.stringify(localStorage)).not.toContain('cocoa');
  });

  it('is counted, not used, when it is damaged', async () => {
    localStorage.setItem(`fofa-forms/${account}/x`, '{"id":"x","name":');
    localStorage.setItem(`fofa-forms/${account}/y`, JSON.stringify({ ...cocoa, at: '2026', typed: { ...cocoa.typed, mine: { price: 'much' } } }));
    const forms = await start();
    expect(await forms.readForms(account)).toEqual({ found: [], damaged: 2 });
    forms.forgetDamaged(account);
    await forms.readForms(account);
    expect((await (await start()).readForms(account)).damaged).toBe(0);
  });

  it('is gone after signing out, for this account only', async () => {
    const first = await start();
    await first.keepForm(account, cocoa);
    await first.keepForm(`${account}-other`, cocoa);
    await first.clearForms(account);
    expect(first.knownForm(account, 'cocoa')).toBeUndefined();
    const next = await start();
    expect((await next.readForms(account)).found).toEqual([]);
    expect((await next.readForms(`${account}-other`)).found).toHaveLength(1);
  });

  it('says so when this phone can’t keep it', async () => {
    vi.stubGlobal('localStorage', { ...new FakeStorage(), setItem() { throw new Error('full'); } });
    vi.stubGlobal('indexedDB', { open() { throw new Error('refused'); } });
    expect(await (await start()).keepForm(account, cocoa)).toBe(false);
  });
});
