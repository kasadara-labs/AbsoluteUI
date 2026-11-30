// GitHub issue #16: factories reject null, undefined, and non-element arguments with AbsoluteUIError.
import { describe, expect, it } from 'vitest';
import { AbsoluteUIError } from '@absoluteui/core';
import { TextInput } from '../src/text-input/text-input.js';
import { Tooltip } from '../src/tooltip/tooltip.js';
import { Form } from '../src/form/form.js';
import { Spinner } from '../src/spinner/spinner.js';

const code = (fn: () => unknown): string => {
  try {
    fn();
  } catch (error) {
    if (error instanceof AbsoluteUIError) return error.code;
    return `native ${String(error)}`;
  }
  return 'no error';
};

describe('factory arguments', () => {
  it('reports a missing host or options as AbsoluteUIError', () => {
    expect(code(() => TextInput.create(null as unknown as HTMLElement, { label: 'Name' }))).toBe('ARG_INVALID_HOST');
    expect(code(() => TextInput.create(document.createElement('div'), undefined as unknown as { label: string }))).toBe('ARG_INVALID_OPTIONS');
    expect(code(() => Tooltip.create(undefined as unknown as HTMLElement, { content: 'Help' }))).toBe('ARG_INVALID_HOST');
    expect(code(() => Form.create('form' as unknown as HTMLFormElement))).toBe('ARG_INVALID_HOST');
  });

  it('keeps valid calls working, including optional options', () => {
    const host = document.createElement('div');
    document.body.append(host);
    expect(code(() => { TextInput.create(host, { label: 'Name' }).destroy(); })).toBe('no error');
    const spinnerHost = document.createElement('div');
    document.body.append(spinnerHost);
    expect(code(() => { Spinner.create(spinnerHost).destroy(); })).toBe('no error');
  });
});
