import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadWorkspace } from '../../src/data/workspace';
import { parseLegacy } from '../../src/import/legacy';
import { findProblems, moveToAccount } from '../../src/import/move';
import { messyJson, sampleJson } from '../helpers/fixtures';
import { newAccount } from './accounts';

const PRIVATE_EXPORT = 'private/export.json';

async function expectCleanMove(json: string) {
  const client = await newAccount({ member: true });
  const data = parseLegacy(json);

  const first = await moveToAccount(client, data);
  expect(first).toMatchObject({ cakes: data.cakes.length, ingredients: data.ingredients.length, problems: [] });
  const before = await loadWorkspace(client);
  expect(before.settings).toEqual(data.settings);

  expect((await moveToAccount(client, data)).problems).toEqual([]);
  expect(await loadWorkspace(client)).toEqual(before);
  return { data, before };
}

describe('moving old data', () => {
  it('moves the sample data once', () => expectCleanMove(sampleJson));
  it('moves incomplete data without losing rows', () => expectCleanMove(messyJson));
  it.skipIf(!existsSync(PRIVATE_EXPORT))('moves the real export', () =>
    expectCleanMove(readFileSync(PRIVATE_EXPORT, 'utf8')));

  it('notices a missing cake and a different price', async () => {
    const { data, before } = await expectCleanMove(messyJson);
    expect(findProblems(data, { ...before, cakes: before.cakes.slice(1) })).toEqual(['Scaled is missing.']);
    expect(findProblems(data, { ...before, settings: { ...before.settings, hourlyRate: 99 } }))
      .toEqual(["Scaled doesn't match the old version."]);
  });
});
