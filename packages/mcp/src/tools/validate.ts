/**
 * Validation tools (docs/PLAN-R15-MCP.md section 5): validate_usage (rule checks of a snippet),
 * get_schema and validate_dashboard (R15-15: the library's own DOM-free dashboard schema, checker, and
 * migration, bundled into this package at build time). Input is never run, fetched, or stored.
 */
import { checkDefinition, migrateDefinition } from '@absoluteui/components/dashboard';
import { builtInWidgetContract, builtInWidgetContracts, builtInWidgetTypes, definitionSchema } from '@absoluteui/components/dashboard/schema';
import type { ToolDefinition } from '../surface.js';
import { ToolInputError } from '../surface.js';
import type { Content } from '../content/types.js';
import { optionalString, requiredString, stringList, toJson } from './util.js';
import { validateUsage } from '../validate/usage.js';

const MAX_CODE = 50_000;
const MAX_DEFINITION = 200_000;
const MAX_DEPTH = 64;
const MAX_WIDGET_ISSUES = 200;
const TYPE_PATTERN = '^([a-z][a-z0-9-]{0,31}:)?[a-z][a-z0-9-]{0,47}$';

interface Issue {
  readonly path: string;
  readonly code: string;
  readonly expected: string;
}

/** The built-in widget catalog without its check functions (plain JSON). */
function widgetCatalog(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const name of builtInWidgetTypes) {
    const c = builtInWidgetContracts[name];
    if (c === undefined) continue;
    out[name] = { label: c.label, description: c.description, category: c.category, defaultSize: c.defaultSize, inputs: c.inputs, options: c.options, builderFields: c.optionFields.map((f) => f.name) };
  }
  return out;
}

/**
 * Widget types and options (GitHub issue #2): built-in types are checked against their contracts, types the
 * caller declares as custom are listed as unchecked, and any other type is an issue. Malformed widgets are
 * left to the structural checker.
 */
function checkWidgets(definition: unknown, custom: ReadonlySet<string>): { issues: Issue[]; unchecked: { path: string; type: string }[] } {
  const issues: Issue[] = [];
  const unchecked: { path: string; type: string }[] = [];
  if (definition === null || typeof definition !== 'object' || Array.isArray(definition)) return { issues, unchecked };
  const widgets = (definition as { widgets?: unknown }).widgets;
  if (!Array.isArray(widgets)) return { issues, unchecked };
  widgets.forEach((widget: unknown, i) => {
    if (issues.length >= MAX_WIDGET_ISSUES || widget === null || typeof widget !== 'object' || Array.isArray(widget)) return;
    const { type, options } = widget as { type?: unknown; options?: unknown };
    if (typeof type !== 'string') return;
    const base = `/widgets/${String(i)}`;
    const contract = builtInWidgetContract(type);
    if (contract === undefined) {
      if (custom.has(type)) unchecked.push({ path: `${base}/type`, type });
      else issues.push({ path: `${base}/type`, code: 'unknown-widget-type', expected: `a built-in widget type (${builtInWidgetTypes.join(', ')}) or a custom type listed in customWidgetTypes` });
      return;
    }
    if (options !== undefined && (options === null || typeof options !== 'object' || Array.isArray(options))) return;
    for (const issue of contract.checkOptions((options ?? {}) as Parameters<typeof contract.checkOptions>[0])) {
      if (issues.length >= MAX_WIDGET_ISSUES) break;
      issues.push({ path: `${base}/options${issue.path}`, code: 'widget-option', expected: issue.expected });
    }
  });
  return { issues, unchecked };
}

/** Nesting depth of JSON text (string-aware), without parsing it. */
function jsonDepth(text: string): number {
  let depth = 0;
  let max = 0;
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === '\\') i++;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === '{' || ch === '[') max = Math.max(max, ++depth);
    else if (ch === '}' || ch === ']') depth--;
  }
  return max;
}

export function validationTools(content: Content): ToolDefinition[] {
  const validate: ToolDefinition = {
    name: 'validate_usage',
    title: 'Check AbsoluteUI usage',
    description:
      'Static rule checks of a TypeScript or Angular snippet against this AbsoluteUI version: published entry points, stylesheets, option, event, and method names, the position of the options object in create/enhance/apply calls, accessible names, Angular selectors, directives, inputs, and outputs, HTML-string APIs that break the Content Security Policy, third-party icons, and unavailable adapters. The snippet is never run or stored. It does not check argument types, overload resolution, or values: run the project\'s own tsc afterwards.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['code', 'framework'],
      properties: { code: { type: 'string', minLength: 1, maxLength: MAX_CODE }, framework: { enum: ['ts', 'angular'] } },
    },
    outputSchema: {
      type: 'object',
      required: ['framework', 'diagnostics', 'summary', 'typeCheck'],
      properties: {
        diagnostics: { type: 'array', items: { type: 'object', required: ['severity', 'rule', 'message', 'line', 'column'], properties: { severity: { enum: ['error', 'warning', 'info'] } } } },
      },
    },
    run: (args) => {
      const code = requiredString(args, 'code');
      const framework = optionalString(args, 'framework') === 'angular' ? 'angular' : 'ts';
      const { diagnostics, componentsUsed } = validateUsage(content, code, framework);
      const count = (s: string): number => diagnostics.filter((d) => d.severity === s).length;
      return {
        framework,
        version: content.version,
        componentsUsed: [...componentsUsed],
        diagnostics: toJson(diagnostics),
        summary: { errors: count('error'), warnings: count('warning'), infos: count('info') },
        typeCheck:
          framework === 'angular'
            ? 'Not type-checked here. Run the project build (ng build) or tsc --noEmit with strict templates; it checks types against the installed @absoluteui/* packages.'
            : 'Not type-checked here. Run the project\'s tsc --noEmit; it checks types against the installed @absoluteui/* packages.',
      };
    },
  };

  const getSchema: ToolDefinition = {
    name: 'get_schema',
    title: 'Get a JSON Schema',
    description: 'The JSON Schema 2020-12 of an AbsoluteUI document format. "dashboard": a configurable dashboard definition (widgets, layout, data sources, variables, pages), plus builtInWidgets: every built-in widget type with its inputs (filled through map) and the complete options it accepts. The schema describes structure; validate_dashboard also checks references, widget types, and widget options.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['name'],
      properties: {
        name: { enum: ['dashboard'] },
        widgetTypes: { type: 'array', items: { type: 'string', minLength: 1, maxLength: 64, pattern: '^[a-z][a-z0-9-]*(\\.[a-z][a-z0-9-]*)*$' }, uniqueItems: true, minItems: 1, maxItems: 100, description: 'Restrict widget types to these registered names.' },
      },
    },
    outputSchema: { type: 'object', required: ['name', 'schema'] },
    run: (args) => {
      const widgetTypes = stringList(args, 'widgetTypes');
      const schema = definitionSchema(widgetTypes ? { widgetTypes } : {});
      return { name: 'dashboard', schema: toJson(schema), builtInWidgets: toJson(widgetCatalog()), guide: `${content.docsUrl}/components/dashboard/` };
    },
  };

  const validateDashboard: ToolDefinition = {
    name: 'validate_dashboard',
    title: 'Check a dashboard definition',
    description: "Checks a dashboard definition (JSON text) with AbsoluteUI's own checker: structure, unique ids, declared data sources, variables, pages, widget types, and the options of built-in widgets (get_schema lists them); older versions are upgraded first. A type that is not built in is an issue unless it is listed in customWidgetTypes; custom widgets' options are not checked and are reported in uncheckedWidgets. Data sources are never contacted.",
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['definition'],
      properties: {
        definition: { type: 'string', minLength: 2, maxLength: MAX_DEFINITION, description: 'The definition as JSON text.' },
        customWidgetTypes: { type: 'array', items: { type: 'string', minLength: 1, maxLength: 80, pattern: TYPE_PATTERN }, uniqueItems: true, maxItems: 100, description: 'Widget types the application registers itself (registerWidgetType); their options are not checked here.' },
      },
    },
    outputSchema: {
      type: 'object',
      required: ['valid', 'issues', 'uncheckedWidgets'],
      properties: {
        valid: { type: 'boolean' },
        issues: { type: 'array', items: { type: 'object', required: ['path', 'code', 'expected'] } },
        uncheckedWidgets: { type: 'array', items: { type: 'object', required: ['path', 'type'] } },
      },
    },
    run: (args) => {
      const text = requiredString(args, 'definition');
      if (jsonDepth(text) > MAX_DEPTH) throw new ToolInputError(`The definition is nested deeper than ${MAX_DEPTH} levels.`);
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new ToolInputError('The definition is not valid JSON text.');
      }
      let current: unknown;
      try {
        current = migrateDefinition(parsed);
      } catch (error) {
        const detail = error instanceof Error ? error.message : 'Unsupported version.';
        return { valid: false, migrated: false, issues: [{ path: '/schemaVersion', code: 'version', expected: detail }], uncheckedWidgets: [], guide: `${content.docsUrl}/components/dashboard/` };
      }
      const custom = new Set(stringList(args, 'customWidgetTypes') ?? []);
      const result = checkDefinition(current);
      const structural: Issue[] = result.ok ? [] : result.issues.map((i) => ({ path: i.path, code: i.code, expected: i.expected }));
      const widgets = checkWidgets(current, custom);
      const issues = [...structural, ...widgets.issues];
      return {
        valid: issues.length === 0,
        migrated: current !== parsed,
        issues: toJson(issues),
        uncheckedWidgets: toJson(widgets.unchecked),
        guide: `${content.docsUrl}/components/dashboard/`,
      };
    },
  };

  return [validate, getSchema, validateDashboard];
}
