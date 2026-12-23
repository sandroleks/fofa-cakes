import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parseSync } from 'vite';
import { describe, expect, it } from 'vitest';
import { newCake } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS, type ShownCake } from '../../src/domain/types';
import { asNew, asSeenAt, asStored, madeFrom, onVersion, recipeOn } from '../../src/domain/versions';

const old: ShownCake = { ...newCake('lemon', DEFAULT_SETTINGS), name: 'Hers', myPrice: 70, weightLabel: 'old', version: 1, after: 'x' };
const there: ShownCake = { ...old, name: 'Stored', labourHours: 5, myPrice: 65, weightLabel: 'new', version: 4, after: 'y' };

describe('a cake gets a version only together with all of it', () => {
  it('her recipe takes everything else from the version it goes on', () => {
    expect(recipeOn(old, there)).toEqual({ ...there, name: 'Hers', labourHours: old.labourHours });
  });

  it('her fields go on top, and nothing else of the copy they come from', () => {
    expect(onVersion(there, { myPrice: 70 })).toEqual({ ...there, myPrice: 70 });
    expect(onVersion(there, old)).toMatchObject({ version: 4, after: 'y' });
  });

  it('the same cake can be stored, marked, new, or older than it looks', () => {
    expect(asStored(old, 2)).toEqual({ ...madeFrom(old, undefined), version: 2 });
    expect(madeFrom(old, undefined)).not.toHaveProperty('after');
    expect(asNew(old, 'other')).toMatchObject({ id: 'other', legacyId: null, version: 0, name: 'Hers' });
    expect(asSeenAt(there, old)).toEqual({ ...there, version: 1, after: 'x' });
  });

  type Node = { type: string; start: number; [key: string]: unknown };
  const isNode = (value: unknown): value is Node => typeof value === 'object' && value !== null && typeof (value as Node).type === 'string';

  /** Object literals that copy something and set its version or mark, and assignments to either. */
  function byHand(name: string, text: string): string[] {
    const { program, errors } = parseSync(name, text);
    expect(errors, name).toEqual([]);
    const found: string[] = [];
    const isMark = (key: unknown) => isNode(key) && ['version', 'after'].includes(String(key.name ?? key.value));
    /** Not `...(yes && { a })`, which only adds something. */
    const copiesOf = ({ type, right, consequent, alternate, expression }: Node): boolean => (type === 'ObjectExpression' ? false
      : type === 'ParenthesizedExpression' ? copiesOf(expression as Node) : type === 'LogicalExpression' ? copiesOf(right as Node)
        : type === 'ConditionalExpression' ? copiesOf(consequent as Node) || copiesOf(alternate as Node) : true);
    /** `spread`: it is inside of `...( )`, and so part of the object around it. */
    const visit = (node: Node, spread: boolean) => {
      const say = () => found.push(`${name}:${text.slice(0, node.start).split('\n').length} ${text.slice(node.start, node.start + 80)}`);
      if (node.type === 'ObjectExpression') {
        const all = node.properties as Node[];
        const copies = spread || all.some(({ type, argument }) => type === 'SpreadElement' && copiesOf(argument as Node));
        if (copies && all.some(({ type, key }) => type === 'Property' && isMark(key))) say();
      }
      if (node.type === 'AssignmentExpression' && isNode(node.left) && node.left.type === 'MemberExpression' && isMark(node.left.property)) say();
      const inside = node.type === 'SpreadElement' || (spread && ['LogicalExpression', 'ConditionalExpression', 'ParenthesizedExpression'].includes(node.type));
      for (const value of Object.values(node)) for (const child of [value].flat()) if (isNode(child)) visit(child, inside);
    };
    visit(program as unknown as Node, false);
    return found;
  }

  it('nowhere else is it set by hand', () => {
    // What it has to find.
    expect(byHand('a.ts', 'const a = { ...cake, version };')).toHaveLength(1);
    expect(byHand('a.ts', 'const a = { ...cake, version: 3 };')).toHaveLength(1);
    expect(byHand('a.ts', 'const a = { ...cake, ...(id && { after: id }) };')).toHaveLength(1);
    expect(byHand('a.ts', 'cake.version = 3;')).toHaveLength(1);
    expect(byHand('a.ts', "const a = { kind: 'saved', version: 3 };")).toHaveLength(0);

    const src = join(import.meta.dirname, '../../src');
    const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((file) => /\.tsx?$/.test(file) && file !== join('domain', 'versions.ts'));
    expect(files.length).toBeGreaterThan(80);
    expect(files.flatMap((file) => byHand(relative(src, join(src, file)), readFileSync(join(src, file), 'utf8')))).toEqual([]);
  });
});
