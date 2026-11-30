// Built-in widget contracts (GitHub issues #2, #5, #20): the DOM-free catalog matches the registered
// widgets, every documented option is accepted, and anything else is reported.
import { describe, expect, it } from 'vitest';
import { builtInWidgets } from '../src/dashboard/widgets/index.js';
import { builtInWidgetContract, builtInWidgetContracts, builtInWidgetTypes } from '../src/dashboard/schema/index.js';

describe('built-in widget contracts', () => {
  it('cover exactly the built-in widget types, with the same catalog fields and checks', () => {
    expect(builtInWidgetTypes).toEqual(Object.keys(builtInWidgets));
    for (const name of builtInWidgetTypes) {
      const contract = builtInWidgetContracts[name];
      const type = builtInWidgets[name];
      expect(contract && type, name).toBeTruthy();
      if (!contract || !type) continue;
      expect(type.label).toBe(contract.label);
      expect(type.defaultSize).toEqual(contract.defaultSize);
      expect(type.optionFields).toEqual(contract.optionFields);
      expect(type.checkOptions?.({ notARealOption: 1 })).toEqual(contract.checkOptions({ notARealOption: 1 }));
      for (const field of contract.optionFields) expect(contract.options.some((o) => o.name === field.name), `${name}.${field.name}`).toBe(true);
    }
  });

  it('accept every documented option key and reject unknown keys', () => {
    for (const name of builtInWidgetTypes) {
      const contract = builtInWidgetContracts[name];
      if (!contract) continue;
      const unknown = contract.checkOptions({ notARealOption: 1 }).find((i) => i.path === '/notARealOption');
      expect(unknown, name).toBeDefined();
      for (const option of contract.options) {
        // A documented key is never reported as unknown, whatever its value.
        const issues = contract.checkOptions({ [option.name]: null });
        expect(issues.some((i) => i.path === `/${option.name}` && i.expected === unknown?.expected), `${name}.${option.name}`).toBe(false);
      }
    }
  });

  it('report required options and nested paths', () => {
    expect(builtInWidgetContract('text')?.checkOptions({})).toEqual([{ path: '/text', expected: 'a string' }]);
    const bar = builtInWidgetContract('bar-chart')?.checkOptions({ category: 'c', series: [{ label: 'x' }] }) ?? [];
    expect(bar.map((i) => i.path)).toContain('/series/0/field');
  });

  it('kpi accepts deltaFormat and its older name deltaMode with valid values only', () => {
    const kpi = builtInWidgetContract('kpi');
    expect(kpi?.checkOptions({ deltaFormat: 'absolute' })).toEqual([]);
    expect(kpi?.checkOptions({ deltaMode: 'percent' })).toEqual([]);
    expect(kpi?.checkOptions({ deltaMode: 'zz' }).map((i) => i.path)).toEqual(['/deltaMode']);
    expect(kpi?.checkOptions({ deltaMode: 1 }).map((i) => i.path)).toEqual(['/deltaMode']);
    expect(kpi?.checkOptions({ deltaFormat: 'percent', deltaMode: 'absolute' }).map((i) => i.path)).toEqual(['/deltaMode']);
  });

  it('do not resolve inherited names such as __proto__', () => {
    expect(builtInWidgetContract('__proto__')).toBeUndefined();
    expect(builtInWidgetContract('constructor')).toBeUndefined();
  });
});
