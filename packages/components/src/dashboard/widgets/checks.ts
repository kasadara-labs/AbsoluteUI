/**
 * Built-in widget checks (DOM-free): option readers, option checks, and the catalog fields of the
 * built-in widget types. The renderers in `./index.ts` and the documented contracts in `./contracts.ts`
 * both use them, so the checks and the runtime cannot drift (GitHub issues #2 and #5).
 */
import type { GaugeBand } from '../../gauge/gauge.js';
import type { DataTableColumnType } from '../../data-table/model.js';
import type { JsonObject } from '../definition.js';
import type { WidgetInputSpec, WidgetOptionIssue, WidgetOptionSpec } from '../registry.js';
import { OptionReader } from './options.js';

export type Color = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export const TONES = ['neutral', 'info', 'success', 'warning', 'danger'] as const;
export type Tone = (typeof TONES)[number];

/* ------------------------------------------------------------------ shared readers */

export interface Threshold {
  readonly above?: number;
  readonly below?: number;
  readonly tone: Tone;
}

export function readThresholds(r: OptionReader): Threshold[] | undefined {
  return r.list(
    'thresholds',
    (t) => {
      const tone = t.oneOf('tone', TONES);
      const above = t.number('above');
      const below = t.number('below');
      if (tone === undefined) {
        if (t.raw('tone') === undefined) t.issues.push({ path: '/tone', expected: `one of: ${TONES.join(', ')}` });
        return undefined;
      }
      if (above === undefined && below === undefined) {
        t.issues.push({ path: '/above', expected: 'above or below' });
        return undefined;
      }
      const out: { above?: number; below?: number; tone: Tone } = { tone };
      if (above !== undefined) out.above = above;
      if (below !== undefined) out.below = below;
      return out;
    },
    ['above', 'below', 'tone'],
    10,
  );
}

export interface SeriesSpec {
  field: string;
  label: string;
  color?: Color;
}

export function seriesSpec(r: OptionReader): SeriesSpec[] | undefined {
  return r.list(
    'series',
    (s) => {
      const f = s.string('field', 128, true);
      const label = s.string('label', 200) ?? f;
      const color = s.color('color');
      if (f === undefined || label === undefined) return undefined;
      return color === undefined ? { field: f, label } : { field: f, label, color };
    },
    ['field', 'label', 'color'],
    8,
    true,
  );
}

export function gaugeBands(r: OptionReader): GaugeBand[] | undefined {
  return r.list(
    'bands',
    (b) => {
      const to = b.number('to', true);
      const label = b.string('label', 100, true);
      const color = b.color('color');
      if (to === undefined || label === undefined) return undefined;
      const band: GaugeBand = { to, label };
      if (color !== undefined) band.color = color;
      return band;
    },
    ['to', 'label', 'color'],
    8,
  );
}

export const COLUMN_TYPES = ['text', 'number', 'currency', 'date', 'datetime', 'boolean'] as const;

export interface ColumnSpec {
  field: string;
  header: string;
  type?: DataTableColumnType;
  currency?: string;
}

export function columnSpecs(r: OptionReader): ColumnSpec[] | undefined {
  return r.list(
    'columns',
    (c) => {
      const f = c.string('field', 128, true);
      const header = c.string('header', 200) ?? f;
      const type = c.oneOf('type', COLUMN_TYPES);
      const currency = c.string('currency', 3);
      if (currency !== undefined && !/^[A-Z]{3}$/.test(currency)) c.issues.push({ path: '/currency', expected: 'ISO 4217 code such as EUR' });
      if (f === undefined || header === undefined) return undefined;
      const spec: ColumnSpec = { field: f, header };
      if (type) spec.type = type;
      if (currency) spec.currency = currency;
      return spec;
    },
    ['field', 'header', 'type', 'currency'],
    30,
  );
}

export const DELTA_FORMATS = ['percent', 'absolute'] as const;
export type DeltaFormat = (typeof DELTA_FORMATS)[number];

/**
 * KPI change format: `deltaFormat`, or its older name `deltaMode` (accepted with the same values, GitHub
 * issue #20). Both given with different values is an issue.
 */
export function kpiDeltaFormat(r: OptionReader): DeltaFormat | undefined {
  const format = r.oneOf('deltaFormat', DELTA_FORMATS);
  const mode = r.oneOf('deltaMode', DELTA_FORMATS);
  if (format !== undefined && mode !== undefined && format !== mode) r.issues.push({ path: '/deltaMode', expected: 'the same value as deltaFormat (deltaMode is its older name)' });
  return format ?? mode;
}

export const PROGRESS_TONES = ['default', 'success', 'warning', 'error'] as const;

/* ------------------------------------------------------------------ option keys */

export const KPI_KEYS = ['format', 'comparisonLabel', 'description', 'trendColor', 'thresholds', 'deltaFormat', 'deltaMode'] as const;
export const LINE_KEYS = ['x', 'series', 'area', 'format', 'hideLabel'] as const;
export const BAR_KEYS = ['category', 'series', 'orientation', 'layout', 'format', 'hideLabel'] as const;
export const PIE_KEYS = ['label', 'value', 'donut', 'format', 'hideLabel'] as const;
export const GAUGE_KEYS = ['min', 'max', 'target', 'bands', 'format', 'hideLabel'] as const;
export const SPARK_KEYS = ['field', 'variant', 'color', 'format'] as const;
export const BULLET_KEYS = ['label', 'value', 'target', 'format', 'hideLabel'] as const;
export const TABLE_KEYS = ['columns', 'pageSize', 'searchable', 'selectable'] as const;
export const LIST_KEYS = ['label', 'value', 'format', 'selectable'] as const;
export const PROGRESS_KEYS = ['min', 'max', 'tone', 'description', 'thresholds'] as const;
export const TEXT_KEYS = ['text'] as const;

/* ------------------------------------------------------------------ checks */

export type Check = (options: JsonObject) => readonly WidgetOptionIssue[];

const checkKpi: Check = (options) => {
  const r = new OptionReader(options, KPI_KEYS);
  r.format();
  r.string('comparisonLabel');
  r.string('description', 500);
  r.color('trendColor');
  readThresholds(r);
  kpiDeltaFormat(r);
  return r.issues;
};

const checkLine: Check = (options) => {
  const r = new OptionReader(options, LINE_KEYS);
  r.string('x', 128, true);
  seriesSpec(r);
  r.boolean('area');
  r.boolean('hideLabel');
  r.format();
  return r.issues;
};

const checkBar: Check = (options) => {
  const r = new OptionReader(options, BAR_KEYS);
  r.string('category', 128, true);
  seriesSpec(r);
  r.oneOf('orientation', ['vertical', 'horizontal'] as const);
  r.oneOf('layout', ['grouped', 'stacked'] as const);
  r.boolean('hideLabel');
  r.format();
  return r.issues;
};

const checkPie: Check = (options) => {
  const r = new OptionReader(options, PIE_KEYS);
  r.string('label', 128, true);
  r.string('value', 128, true);
  r.boolean('donut');
  r.boolean('hideLabel');
  r.format();
  return r.issues;
};

const checkGauge: Check = (options) => {
  const r = new OptionReader(options, GAUGE_KEYS);
  const min = r.number('min');
  const max = r.number('max');
  if (min !== undefined && max !== undefined && min >= max) r.issues.push({ path: '/max', expected: 'max greater than min' });
  r.number('target');
  gaugeBands(r);
  r.boolean('hideLabel');
  r.format();
  return r.issues;
};

const checkSparkline: Check = (options) => {
  const r = new OptionReader(options, SPARK_KEYS);
  r.string('field', 128);
  r.oneOf('variant', ['line', 'bar'] as const);
  r.color('color');
  r.format();
  return r.issues;
};

const checkBullet: Check = (options) => {
  const r = new OptionReader(options, BULLET_KEYS);
  r.string('label', 128, true);
  r.string('value', 128, true);
  r.string('target', 128);
  r.boolean('hideLabel');
  r.format();
  return r.issues;
};

const checkTable: Check = (options) => {
  const r = new OptionReader(options, TABLE_KEYS);
  columnSpecs(r);
  const size = r.number('pageSize');
  if (size !== undefined && (!Number.isInteger(size) || size < 5 || size > 200)) r.issues.push({ path: '/pageSize', expected: 'integer from 5 to 200' });
  r.boolean('searchable');
  r.boolean('selectable');
  return r.issues;
};

const checkList: Check = (options) => {
  const r = new OptionReader(options, LIST_KEYS);
  r.string('label', 128, true);
  r.string('value', 128);
  r.format();
  r.boolean('selectable');
  return r.issues;
};

const checkProgress: Check = (options) => {
  const r = new OptionReader(options, PROGRESS_KEYS);
  const min = r.number('min');
  const max = r.number('max');
  if (min !== undefined && max !== undefined && min >= max) r.issues.push({ path: '/max', expected: 'max greater than min' });
  r.oneOf('tone', PROGRESS_TONES);
  r.string('description', 500);
  readThresholds(r);
  return r.issues;
};

const checkText: Check = (options) => {
  const r = new OptionReader(options, TEXT_KEYS);
  r.string('text', 2000, true);
  return r.issues;
};

/* ------------------------------------------------------------------ catalog */

/** Catalog fields and option check of a built-in widget type. */
export interface BuiltInWidgetEntry {
  readonly label: string;
  readonly description: string;
  readonly category: string;
  readonly defaultSize: { readonly w: number; readonly h: number };
  /** Inputs filled through the widget's `map` (input name to JSON Pointer into the source data). */
  readonly inputs: readonly WidgetInputSpec[];
  /** The subset of options the visual builder edits as form controls. */
  readonly optionFields: readonly WidgetOptionSpec[];
  /** Checks `options`; no issues means valid. */
  readonly checkOptions: Check;
}

const ROWS: WidgetInputSpec = { name: 'rows', label: 'Rows', kind: 'rows' };

/** Every built-in widget type by its registered name: catalog fields and option checks. */
export const builtInWidgetCatalog: Readonly<Record<string, BuiltInWidgetEntry>> = Object.freeze({
  kpi: {
    label: 'KPI',
    description: 'One number with change and trend (Stat Card).',
    category: 'Metrics',
    defaultSize: { w: 3, h: 2 },
    inputs: [
      { name: 'value', label: 'Value', kind: 'number', required: true },
      { name: 'previous', label: 'Previous value', kind: 'number' },
      { name: 'delta', label: 'Change', kind: 'number' },
      { name: 'trend', label: 'Trend values', kind: 'numbers' },
    ],
    optionFields: [
      { name: 'comparisonLabel', label: 'Comparison label', kind: 'text' },
      { name: 'description', label: 'Description', kind: 'text' },
    ],
    checkOptions: checkKpi,
  },
  'line-chart': {
    label: 'Line chart',
    description: 'Trends over a category or time field.',
    category: 'Charts',
    defaultSize: { w: 6, h: 4 },
    inputs: [ROWS],
    optionFields: [
      { name: 'x', label: 'X field', kind: 'field' },
      { name: 'series', label: 'Value fields', kind: 'fields' },
      { name: 'area', label: 'Area', kind: 'boolean' },
    ],
    checkOptions: checkLine,
  },
  'bar-chart': {
    label: 'Bar chart',
    description: 'Compare values across categories.',
    category: 'Charts',
    defaultSize: { w: 6, h: 4 },
    inputs: [ROWS],
    optionFields: [
      { name: 'category', label: 'Category field', kind: 'field' },
      { name: 'series', label: 'Value fields', kind: 'fields' },
      { name: 'orientation', label: 'Orientation', kind: 'enum', values: ['vertical', 'horizontal'] },
      { name: 'layout', label: 'Layout', kind: 'enum', values: ['grouped', 'stacked'] },
    ],
    checkOptions: checkBar,
  },
  'pie-chart': {
    label: 'Pie chart',
    description: 'Parts of a whole.',
    category: 'Charts',
    defaultSize: { w: 4, h: 4 },
    inputs: [ROWS],
    optionFields: [
      { name: 'label', label: 'Label field', kind: 'field' },
      { name: 'value', label: 'Value field', kind: 'field' },
      { name: 'donut', label: 'Donut', kind: 'boolean' },
    ],
    checkOptions: checkPie,
  },
  gauge: {
    label: 'Gauge',
    description: 'One value on a scale with bands and a target.',
    category: 'Metrics',
    defaultSize: { w: 3, h: 3 },
    inputs: [{ name: 'value', label: 'Value', kind: 'number', required: true }],
    optionFields: [
      { name: 'min', label: 'Minimum', kind: 'number' },
      { name: 'max', label: 'Maximum', kind: 'number' },
      { name: 'target', label: 'Target', kind: 'number' },
    ],
    checkOptions: checkGauge,
  },
  sparkline: {
    label: 'Sparkline',
    description: 'A compact trend line or bars.',
    category: 'Metrics',
    defaultSize: { w: 3, h: 2 },
    inputs: [
      { name: 'values', label: 'Values', kind: 'numbers' },
      ROWS,
    ],
    optionFields: [
      { name: 'field', label: 'Value field (with rows)', kind: 'field' },
      { name: 'variant', label: 'Variant', kind: 'enum', values: ['line', 'bar'] },
    ],
    checkOptions: checkSparkline,
  },
  'bullet-chart': {
    label: 'Bullet chart',
    description: 'Measures against targets.',
    category: 'Charts',
    defaultSize: { w: 6, h: 3 },
    inputs: [ROWS],
    optionFields: [
      { name: 'label', label: 'Label field', kind: 'field' },
      { name: 'value', label: 'Value field', kind: 'field' },
      { name: 'target', label: 'Target field', kind: 'field' },
    ],
    checkOptions: checkBullet,
  },
  table: {
    label: 'Table',
    description: 'Rows and columns with sorting and paging (Data Table).',
    category: 'Data',
    defaultSize: { w: 6, h: 5 },
    inputs: [ROWS],
    optionFields: [
      { name: 'columns', label: 'Columns', kind: 'fields' },
      { name: 'searchable', label: 'Search box', kind: 'boolean' },
    ],
    checkOptions: checkTable,
  },
  list: {
    label: 'List',
    description: 'Ranked label and value pairs.',
    category: 'Data',
    defaultSize: { w: 3, h: 4 },
    inputs: [ROWS],
    optionFields: [
      { name: 'label', label: 'Label field', kind: 'field' },
      { name: 'value', label: 'Value field', kind: 'field' },
    ],
    checkOptions: checkList,
  },
  progress: {
    label: 'Progress',
    description: 'Progress toward a goal (Progress Bar).',
    category: 'Metrics',
    defaultSize: { w: 3, h: 2 },
    inputs: [{ name: 'value', label: 'Value', kind: 'number', required: true }],
    optionFields: [
      { name: 'max', label: 'Goal', kind: 'number' },
      { name: 'description', label: 'Description', kind: 'text' },
    ],
    checkOptions: checkProgress,
  },
  text: {
    label: 'Text',
    description: 'Plain text notes (no HTML).',
    category: 'Content',
    defaultSize: { w: 4, h: 2 },
    inputs: [],
    optionFields: [{ name: 'text', label: 'Text', kind: 'text' }],
    checkOptions: checkText,
  },
} satisfies Record<string, BuiltInWidgetEntry>);

/** Names of the built-in widget types, in catalog order. */
export const builtInWidgetTypes: readonly string[] = Object.freeze(Object.keys(builtInWidgetCatalog));
