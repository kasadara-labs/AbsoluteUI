// Regressions for the GitHub issues of the 0.13.x evaluation (kasadara-labs/AbsoluteUI #2, #3, #5).
import { describe, expect, it } from 'vitest';
import { client, content } from './support.js';
import { isJsonArray, isJsonObject, stringOf, type JsonObject, type JsonValue } from '../src/protocol/jsonrpc.js';
import { paginate, size } from '../src/tools/util.js';

const c = client();
const LIMIT = 25_000;

/** Concatenates the pages of one part: arrays append, strings join, objects merge key by key. */
function merge(into: JsonValue | undefined, page: JsonValue): JsonValue {
  if (into === undefined) return page;
  if (isJsonArray(into) && isJsonArray(page)) return [...into, ...page];
  if (typeof into === 'string' && typeof page === 'string') return into + page;
  if (isJsonObject(into) && isJsonObject(page)) {
    const out: Record<string, JsonValue> = { ...into };
    for (const [k, v] of Object.entries(page)) out[k] = merge(out[k], v);
    return out;
  }
  throw new Error('pages of different shapes');
}

describe('paginate', () => {
  it('splits arrays, objects, and strings in order and restores them', () => {
    const value: JsonValue = { a: 'x'.repeat(5000), list: Array.from({ length: 300 }, (_, i) => ({ id: i, text: 'y'.repeat(40) })), tail: 1 };
    const pages = paginate(value, 2000);
    expect(pages.length).toBeGreaterThan(5);
    for (const p of pages) expect(size(p)).toBeLessThanOrEqual(2000);
    expect(pages.reduce<JsonValue | undefined>(merge, undefined)).toEqual(value);
    expect(paginate({ tiny: true }, 2000)).toEqual([{ tiny: true }]);
  });
});

describe('oversized parts come in pages (#3)', () => {
  it('get_component returns every Data Grid option across pages', async () => {
    const first = await c.call('get_component', { name: 'data-grid', sections: ['options'] });
    expect(first.isError, first.text.slice(0, 200)).toBe(false);
    const pagination = first.data.pagination as JsonObject;
    expect(pagination).toMatchObject({ part: 'options', page: 1 });
    const pages = pagination.pages as number;
    expect(pages).toBeGreaterThan(1);
    let whole: JsonValue | undefined;
    for (let page = 1; page <= pages; page++) {
      const r = await c.call('get_component', { name: 'data-grid', sections: ['options'], page });
      expect(r.text.length).toBeLessThan(LIMIT);
      expect((r.data.pagination as JsonObject).nextPage).toBe(page < pages ? page + 1 : undefined);
      whole = merge(whole, (r.data.sections as JsonObject).options as JsonValue);
    }
    const grid = content().components.find((x) => x.name === 'data-grid');
    expect((whole as JsonObject).options).toEqual(JSON.parse(JSON.stringify(grid?.api.options)));
    const out = await c.call('get_component', { name: 'data-grid', sections: ['options'], page: pages + 1 });
    expect(out.isError).toBe(true);
    expect(out.text).toMatch(/out of range/);
    expect((await c.call('get_component', { name: 'data-grid', sections: ['options', 'events'], page: 1 })).text).toMatch(/exactly one section/);
  });

  it('get_angular returns the whole AuiDataGrid declaration across pages', async () => {
    const first = await c.call('get_angular', { name: 'data-grid', declaration: 'AuiDataGrid' });
    expect(first.isError, first.text.slice(0, 200)).toBe(false);
    const pages = (first.data.pagination as JsonObject).pages as number;
    expect(pages).toBeGreaterThan(1);
    let whole: JsonValue | undefined;
    for (let page = 1; page <= pages; page++) {
      const r = await c.call('get_angular', { name: 'data-grid', declaration: 'AuiDataGrid', page });
      expect(r.text.length).toBeLessThan(LIMIT);
      whole = merge(whole, (r.data.parts as JsonObject).AuiDataGrid as JsonValue);
    }
    const declaration = content().angular.find((e) => e.entry === 'data-grid')?.declarations.find((d) => d.name === 'AuiDataGrid');
    expect(whole).toEqual(JSON.parse(JSON.stringify(declaration)));
    expect((await c.call('get_angular', { name: 'data-grid', page: 2 })).text).toMatch(/needs "declaration"/);
  });

  it('a small single part keeps the plain answer', async () => {
    const r = await c.call('get_component', { name: 'button', sections: ['events'] });
    expect(r.data.pagination).toBeUndefined();
    expect((r.data.sections as JsonObject).events).toBeDefined();
  });
});

describe('dashboard widget types and options (#2, #5)', () => {
  const widget = (type: string, options?: JsonObject): JsonObject => ({ id: 'w1', type, title: 'Probe', ...(options ? { options } : {}), layout: { x: 0, y: 0, w: 4, h: 2 } });
  const check = async (widgets: JsonObject[], customWidgetTypes?: string[]): Promise<JsonObject> =>
    (await c.call('validate_dashboard', { definition: JSON.stringify({ schemaVersion: 1, id: 'probe', title: 'Probe', widgets }), ...(customWidgetTypes ? { customWidgetTypes } : {}) })).data;

  it('rejects unknown widget types', async () => {
    const r = await check([widget('definitely-not-a-widget')]);
    expect(r).toMatchObject({ valid: false, issues: [{ path: '/widgets/0/type', code: 'unknown-widget-type' }] });
  });

  it('accepts declared custom types and lists them as unchecked', async () => {
    const r = await check([widget('acme:map', { anything: 1 })], ['acme:map']);
    expect(r).toMatchObject({ valid: true, issues: [], uncheckedWidgets: [{ path: '/widgets/0/type', type: 'acme:map' }] });
  });

  it('reports invalid options of built-in widgets with precise paths', async () => {
    const text = await check([widget('text', { text: 'Hello', notARealOption: 123 })]);
    expect(text).toMatchObject({ valid: false, issues: [{ path: '/widgets/0/options/notARealOption', code: 'widget-option' }] });
    const chart = await check([widget('bar-chart', { category: 'region', series: ['amount'], orientation: 'diagonal' })]);
    const paths = (chart.issues as readonly JsonObject[]).map((i) => i.path);
    expect(paths).toEqual(expect.arrayContaining(['/widgets/0/options/series/0', '/widgets/0/options/orientation']));
    const table = await check([widget('table', { pageSize: 3, columns: [{ field: 'a', currency: 'eur' }] })]);
    expect((table.issues as readonly JsonObject[]).map((i) => i.path)).toEqual(expect.arrayContaining(['/widgets/0/options/pageSize', '/widgets/0/options/columns/0/currency']));
    const missing = await check([widget('text')]);
    expect(missing).toMatchObject({ valid: false, issues: [{ path: '/widgets/0/options/text' }] });
  });

  it('accepts valid built-in widgets, KPI deltaFormat, and rejects bad deltaMode (#20)', async () => {
    expect(await check([widget('bar-chart', { category: 'region', series: [{ field: 'amount', label: 'Revenue', color: 2 }] }), { ...widget('kpi', { deltaFormat: 'absolute' }), id: 'w2' }])).toMatchObject({ valid: true, issues: [] });
    expect(await check([widget('kpi', { deltaMode: 'zz' })])).toMatchObject({ valid: false, issues: [{ path: '/widgets/0/options/deltaMode' }] });
    expect(await check([widget('kpi', { deltaMode: 1 })])).toMatchObject({ valid: false });
  });

  it('keeps structural checks and reports both kinds together', async () => {
    const r = await check([widget('nope'), widget('text', { text: 'x' })]);
    const codes = (r.issues as readonly JsonObject[]).map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(['duplicate-id', 'unknown-widget-type']));
  });

  it('get_schema lists every built-in widget with its complete options', async () => {
    const r = await c.call('get_schema', { name: 'dashboard' });
    const catalog = r.data.builtInWidgets as JsonObject;
    expect(Object.keys(catalog)).toEqual(['kpi', 'line-chart', 'bar-chart', 'pie-chart', 'gauge', 'sparkline', 'bullet-chart', 'table', 'list', 'progress', 'text']);
    const bar = catalog['bar-chart'] as JsonObject;
    const series = (bar.options as readonly JsonObject[]).find((o) => o.name === 'series');
    expect(series).toMatchObject({ required: true });
    expect(series?.expected).toEqual(expect.stringContaining('field'));
    expect(r.text.length).toBeLessThan(LIMIT * 4);
  });
});

describe('validate_usage (#4, #9, #11)', () => {
  const run = async (code: string, framework: 'ts' | 'angular'): Promise<JsonObject> => (await c.call('validate_usage', { code, framework })).data;
  const messages = (r: JsonObject): string[] => (r.diagnostics as readonly JsonObject[]).map((d) => `${stringOf(d.rule)}: ${stringOf(d.message)}`);

  it('does not read words of attribute values as inputs', async () => {
    const template = "import { Component } from '@angular/core';\nimport { AuiTextInput } from '@absoluteui/angular/text-input';\n@Component({ imports: [AuiTextInput], template: `<aui-text-input label=\"Full name\" [hint]=\"'Your legal name > nickname'\" name=full></aui-text-input><aui-text-input lable=\"x\"></aui-text-input>` })\nexport class A {}";
    const found = messages(await run(template, 'angular'));
    expect(found.some((m) => /'(Full|name|legal|nickname)'/.test(m) && m.startsWith('unknown-input'))).toBe(false);
    expect(found).toEqual(expect.arrayContaining([expect.stringMatching(/^unknown-input: <aui-text-input> has no input 'lable'/)]));
  });

  it('reports every component of an Angular template, including directives', async () => {
    const template = "import { Component } from '@angular/core';\n@Component({ template: `<form auiForm><aui-text-input label=\"Name\"></aui-text-input><aui-select label=\"Team\" [options]=\"teams\"></aui-select><aui-date-picker label=\"Start\"></aui-date-picker><button auiButton type=\"submit\">Save</button><span [auiTooltip]=\"'Help'\">?</span></form>` })\nexport class A {}";
    const r = await run(template, 'angular');
    expect(r.componentsUsed).toEqual(expect.arrayContaining(['form', 'text-input', 'select', 'date-picker', 'button', 'tooltip']));
  });

  it('checks the position of the options object for each factory signature', async () => {
    const wrong = messages(await run("import { Button } from '@absoluteui/components/button';\nconst b = Button.create(host, { text: 'Save', variant: 'primary' });", 'ts'));
    expect(wrong).toEqual(expect.arrayContaining([expect.stringMatching(/^argument-order: Button\.create\(options\?, doc\?\) takes the options object as argument 1, not 2/)]));
    expect(wrong.some((m) => m.startsWith('unknown-option'))).toBe(false);
    const right = messages(await run("import { Button } from '@absoluteui/components/button';\nconst b = Button.create({ text: 'Save', type: 'submit', variant: 'primary' });\nButton.enhance(el, { label: 'Close', icon: 'close' });", 'ts'));
    expect(right.filter((m) => m.startsWith('argument-order') || m.startsWith('unknown-option'))).toEqual([]);
    const input = messages(await run("import { TextInput } from '@absoluteui/components/text-input';\nTextInput.create(host, { label: 'Name', lable: 'x' });", 'ts'));
    expect(input).toEqual(expect.arrayContaining([expect.stringMatching(/^unknown-option: TextInput has no option 'lable'/)]));
  });
});

describe('get_api root module (#14)', () => {
  it('treats "index" as the package root and never suggests the rejected name', async () => {
    const root = await c.call('get_api', { package: 'core', module: 'index' });
    expect(root.isError, root.text.slice(0, 200)).toBe(false);
    expect(root.data.module).toBeNull();
    const wrong = await c.call('get_api', { package: 'core', module: 'indexx' });
    expect(wrong.isError).toBe(true);
    expect(wrong.text).toMatch(/Omit "module"/);
    expect(wrong.text).not.toMatch(/Did you mean 'indexx'/);
  });
});

describe('documentation matches the published types (#13, #19)', () => {
  const output = (entry: string, declaration: string, kind: 'outputs' | 'inputs', name: string): JsonObject | undefined => {
    const d = content().angular.find((e) => e.entry === entry)?.declarations.find((x) => x.name === declaration);
    const list = d?.[kind];
    return isJsonArray(list) ? list.filter(isJsonObject).find((o) => o.name === name) : undefined;
  };

  it('AuiForm submitted carries values only', () => {
    const submitted = output('form', 'AuiForm', 'outputs', 'submitted');
    expect(stringOf(submitted?.description)).toMatch(/no abort signal/);
  });

  it('AuiAlert message names projected content as the alternative', () => {
    const message = output('alert', 'AuiAlert', 'inputs', 'message');
    expect(message?.required).toBe(false);
    expect(stringOf(message?.description)).toMatch(/projected content/);
  });
});
