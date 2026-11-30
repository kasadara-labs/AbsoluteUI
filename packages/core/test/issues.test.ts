// Regressions for GitHub issues #8, #16, #17, and #18 (kasadara-labs/AbsoluteUI).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AbsoluteUIError, assertFactoryArguments, configureAbsoluteUI, configurationError, defineComponentConfig, resetAbsoluteUIConfig, unregisteredComponentConfig, validators, type GlobalConfigInput } from '../src/index.js';

function catchError(fn: () => void): AbsoluteUIError {
  try {
    fn();
  } catch (error) {
    if (error instanceof AbsoluteUIError) return error;
    throw error;
  }
  throw new Error('expected an AbsoluteUIError');
}

afterEach(() => {
  resetAbsoluteUIConfig();
  vi.unstubAllGlobals();
});

describe('AbsoluteUIError fields are read-only at runtime (#18)', () => {
  it('rejects assignment to name, category, code, and details', () => {
    const e = configurationError('X_CODE', 'Summary.', { property: 'p' });
    for (const key of ['name', 'category', 'code', 'details'] as const) {
      const descriptor = Object.getOwnPropertyDescriptor(e, key);
      expect(descriptor?.writable, key).toBe(false);
      expect(descriptor?.configurable, key).toBe(false);
      expect(() => {
        (e as unknown as Record<string, unknown>)[key] = 'changed';
      }).toThrow(TypeError);
    }
    expect(e.code).toBe('X_CODE');
    expect(e.name).toBe('AbsoluteUIError');
    expect(Object.isFrozen(e.details)).toBe(true);
    expect(e).toBeInstanceOf(Error);
  });
});

describe('unknown option diagnostics never echo arbitrary keys (#17)', () => {
  it('names a likely typo and suggests the option', () => {
    const e = catchError(() => {
      configureAbsoluteUI({ timezon: 'UTC' } as unknown as GlobalConfigInput);
    });
    expect(e.code).toBe('CFG_UNKNOWN_OPTION');
    expect(e.details.property).toBe('config.timezon');
    expect(e.details.remediation).toBe("Did you mean 'timezone'?");
  });

  it('hides keys that are not option-like, such as secrets', () => {
    for (const key of ['sk_live_51HxQ2eKpL9mZ3aB7', 'AKIAIOSFODNN7EXAMPLE', 'ghp_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'passwordForProductionDatabase']) {
      const e = catchError(() => {
        configureAbsoluteUI({ [key]: 'x' });
      });
      expect(e.code).toBe('CFG_UNKNOWN_OPTION');
      expect(e.message).not.toContain(key);
      expect(JSON.stringify(e.details)).not.toContain(key);
      expect(e.details.property).toBe('config.<unknown option>');
      expect(e.details.expected).toContain('locale');
    }
  });

  it('does not resolve inherited names such as __proto__ or constructor as options', () => {
    const e = catchError(() => {
      configureAbsoluteUI(JSON.parse('{"constructor": 1}') as GlobalConfigInput);
    });
    expect(e.code).toBe('CFG_UNKNOWN_OPTION');
  });
});

describe('lazily registered component configuration (#8)', () => {
  it('lists configured sections without a registered component', () => {
    configureAbsoluteUI({ components: { issue8Known: { size: 2 }, notARealComponent: { x: 1 } } } as unknown as GlobalConfigInput);
    defineComponentConfig<{ size: number }>('issue8Known', { size: { default: 1, expected: 'positive integer', validate: validators.integerInRange(1, 1000) } });
    expect(unregisteredComponentConfig()).toEqual(['notARealComponent']);
  });

  it('reports invalid stored defaults when the component registers (development) and throws on create', () => {
    const reportError = vi.fn();
    vi.stubGlobal('reportError', reportError);
    configureAbsoluteUI({ common: { diagnostics: 'development' }, components: { issue8Lazy: { size: -5 } } } as unknown as GlobalConfigInput);
    const handle = defineComponentConfig<{ size: number }>('issue8Lazy', { size: { default: 1, expected: 'positive integer', validate: validators.integerInRange(1, 1000) } });
    expect(reportError).toHaveBeenCalledTimes(1);
    expect((reportError.mock.calls[0]?.[0] as AbsoluteUIError).code).toBe('CFG_INVALID_VALUE');
    expect(catchError(() => handle.resolve()).code).toBe('CFG_INVALID_VALUE');
  });
});

describe('factory arguments (#16)', () => {
  it('throws classifiable errors for missing hosts and options', () => {
    const host = document.createElement('div');
    expect(catchError(() => { assertFactoryArguments('TextInput', 'host', null, {}, true); }).code).toBe('ARG_INVALID_HOST');
    expect(catchError(() => { assertFactoryArguments('TextInput', 'host', 'div', {}, true); }).code).toBe('ARG_INVALID_HOST');
    expect(catchError(() => { assertFactoryArguments('TextInput', 'host', host, undefined, true); }).code).toBe('ARG_INVALID_OPTIONS');
    expect(catchError(() => { assertFactoryArguments('TextInput', 'host', host, null, false); }).code).toBe('ARG_INVALID_OPTIONS');
    expect(() => { assertFactoryArguments('Spinner', 'host', host, undefined, false); }).not.toThrow();
    expect(() => { assertFactoryArguments('TextInput', 'host', host, { label: 'Name' }, true); }).not.toThrow();
  });
});
