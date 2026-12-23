// One set of times and one curve for everything that moves: they are in src/ui/tokens.css, and
// nowhere else. This looks for any other.
import { globSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const files = (pattern: string) => globSync(pattern, { cwd: 'src' }).map((name) => ({ name, text: readFileSync(`src/${name}`, 'utf8') }));
const styles = files('**/*.css').map(({ name, text }) => ({ name, text: text.replace(/\/\*[\s\S]*?\*\//g, '') }));
const code = files('**/*.{ts,tsx}').map(({ name, text }) => ({ name, text: text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '') }));

/** Each declaration about movement, as "file: property: value". */
const declared = styles.filter(({ name }) => name !== 'ui/tokens.css').flatMap(({ name, text }) =>
  [...text.matchAll(/(?<![\w-])((?:transition|animation)(?:-[a-z-]+)?)\s*:\s*([^;}]+)/g)].map(([, property, value]) => ({ name, property: property!, value: value!.trim() })));

/** It doesn't move: it waits before it shows, so that what is there at once needs no word. */
const WAITS = 'show 1ms 400ms both';

describe('movement', () => {
  test('there is something to look at', () => {
    expect(declared.length).toBeGreaterThan(40);
    expect(files('ui/tokens.css')[0]!.text).toMatch(/--ease: cubic-bezier/);
  });

  test('its times are tokens, or parts of one', () => {
    const others = declared.filter(({ value }) => value !== WAITS && value !== 'none' && /(?<![\w.-])(?!0m?s\b)[\d.]+m?s\b/.test(value));
    expect(others).toEqual([]);
  });

  test('nor is there one in a name of its own, or in code', () => {
    // `--move: 250ms` would go unnoticed where `var(--move)` is used.
    const own = [...styles, ...code].filter(({ name }) => name !== 'ui/tokens.css').flatMap(({ name, text }) =>
      [...text.matchAll(/--[\w-]+['"]?\s*[:,]\s*['"`]?[^;,)}\n]*?(?<![\w.-])(?!0m?s\b)[\d.]+m?s\b/g)].map(([found]) => `${name}: ${found}`));
    expect(own).toEqual([]);
    // The helpers of motion.ts take their times from `time()`.
    const given = code.flatMap(({ name, text }) => [...text.matchAll(/\b(?:track|arrive|glide|fadeOut|fadeIn|leave)\(((?:[^()]|\([^()]*\))*)\)/g)]
      .filter(([, inside]) => inside!.split(/,(?![^({]*[)}])/).some((part) => /^\s*[\d.]+\s*$/.test(part))).map(([found]) => `${name}: ${found}`));
    expect(given).toEqual([]);
    expect(code.filter(({ name, text }) => name === 'ui/motion.ts' && /(?:duration|delay)\s*:\s*[1-9.]|\bms\s*=\s*\d/.test(text)).map(({ name }) => name)).toEqual([]);
  });

  test('its curve is the token, and fades and colours are linear', () => {
    expect([...styles, ...code].filter(({ name, text }) => name !== 'ui/tokens.css' && /cubic-bezier|steps\(|ease-(?:in|out)/.test(text)).map(({ name }) => name)).toEqual([]);
    // Without a curve the browser takes one of its own.
    const without = declared.filter(({ property, value }) => (property === 'transition' || property === 'animation') && value !== 'none' && value !== WAITS
      && value.split(/,(?![^(]*\))/).some((part) => part.trim() !== 'none' && !/var\(--ease\)|\blinear\b/.test(part)));
    expect(without).toEqual([]);
  });

  test('only places and fades move, never a size: colours, and the ring of a share, are drawn anew', () => {
    const ALLOWED = ['transform', 'opacity', 'background-color', 'border-color', 'box-shadow', 'color', 'filter', 'stroke-dashoffset'];
    const moved = declared.filter(({ property }) => property === 'transition').flatMap(({ name, value }) =>
      value.split(/,(?![^(]*\))/).map((part) => `${name}: ${part.trim().split(/\s/)[0]}`));
    expect(moved.filter((one) => !ALLOWED.includes(one.split(': ')[1]!))).toEqual([]);
    const frames = styles.flatMap(({ name, text }) => [...text.matchAll(/@keyframes [\w-]+ \{((?:[^{}]*\{[^{}]*\})*)/g)]
      .flatMap(([, inside]) => [...inside!.matchAll(/([a-z-]+)\s*:/g)].map(([, property]) => `${name}: ${property}`)));
    expect(frames.length).toBeGreaterThan(8);
    expect(frames.filter((one) => !['transform', 'opacity', 'visibility'].includes(one.split(': ')[1]!))).toEqual([]);
  });

  test('code starts movement only in motion.ts', () => {
    expect(code.filter(({ name, text }) => name !== 'ui/motion.ts' && /\.animate\(|new Animation\(|new KeyframeEffect\(/.test(text)).map(({ name }) => name)).toEqual([]);
    expect(code.filter(({ text }) => /transition\s*[:=]\s*[`'"][^`'"]*\d/.test(text)).map(({ name }) => name)).toEqual([]);
  });
});
