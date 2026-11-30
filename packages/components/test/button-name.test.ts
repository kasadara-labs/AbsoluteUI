// GitHub issues #7 and #15: Button accessible names.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AbsoluteUIError, configureAbsoluteUI, resetAbsoluteUIConfig } from '@absoluteui/core';
import { Button } from '../src/button/button.js';

const code = (fn: () => unknown): string => {
  try {
    fn();
  } catch (error) {
    return error instanceof AbsoluteUIError ? error.code : 'native';
  }
  return 'ok';
};

afterEach(() => {
  resetAbsoluteUIConfig();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe('Button accessible names', () => {
  it('rejects a whitespace-only label or aria-label on an icon-only button (#7)', () => {
    expect(code(() => Button.create({ icon: 'check', label: '   ' }))).toBe('BUTTON_ICON_ONLY_LABEL');
    const el = document.createElement('button');
    el.setAttribute('aria-label', '  ');
    expect(code(() => Button.enhance(el, { icon: 'check' }))).toBe('BUTTON_ICON_ONLY_LABEL');
    expect(code(() => Button.create({ icon: 'check', label: 'Confirm' }))).toBe('ok');
  });

  it('never writes a whitespace-only aria-label', () => {
    const button = Button.create({ text: 'Save', label: '  ' });
    expect(button.element.hasAttribute('aria-label')).toBe(false);
  });

  it('reports a button without any name in development diagnostics, after synchronous setup (#15)', async () => {
    const reportError = vi.fn();
    vi.stubGlobal('reportError', reportError);
    configureAbsoluteUI({ diagnostics: 'development' });
    const empty = Button.create({});
    document.body.append(empty.element);
    const filled = Button.create({});
    document.body.append(filled.element);
    filled.element.textContent = 'Added right after create';
    const titled = document.createElement('button');
    titled.title = 'Help';
    document.body.append(titled);
    Button.enhance(titled);
    await Promise.resolve();
    expect(reportError).toHaveBeenCalledTimes(1);
    expect((reportError.mock.calls[0]?.[0] as AbsoluteUIError).code).toBe('BUTTON_NAME');
  });

  it('stays silent in production diagnostics', async () => {
    const reportError = vi.fn();
    vi.stubGlobal('reportError', reportError);
    document.body.append(Button.create({}).element);
    await Promise.resolve();
    expect(reportError).not.toHaveBeenCalled();
  });
});
