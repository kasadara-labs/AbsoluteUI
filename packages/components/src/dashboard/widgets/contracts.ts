/**
 * Built-in widget contracts (DOM-free): the catalog of built-in widget types with the complete `options`
 * each accepts, described for people and tools. Exported through `@absoluteui/components/dashboard/schema`
 * for tools that validate definitions without a browser (the MCP server's validate_dashboard, GitHub
 * issues #2 and #5). Kept apart from `./checks.ts` so the widget renderers do not bundle the descriptions.
 */
import { builtInWidgetCatalog, COLUMN_TYPES, DELTA_FORMATS, PROGRESS_TONES, TONES, type BuiltInWidgetEntry } from './checks.js';

/** One key of a widget's `options`. */
export interface WidgetOptionContract {
  readonly name: string;
  /** What the value must be, in words (the same text a failed check reports). */
  readonly expected: string;
  readonly required?: boolean;
  readonly description: string;
}

/** Everything a definition author needs about a built-in widget type. */
export interface BuiltInWidgetContract extends BuiltInWidgetEntry {
  /** Every option the type accepts; any other key is an issue. */
  readonly options: readonly WidgetOptionContract[];
}

const FORMAT: WidgetOptionContract = { name: 'format', expected: 'object of Intl.NumberFormat options (style, currency, currencyDisplay, unit, unitDisplay, notation, compactDisplay, signDisplay, useGrouping, minimumFractionDigits, maximumFractionDigits, minimumIntegerDigits, maximumSignificantDigits)', description: 'Number format of the values, for example { "style": "currency", "currency": "EUR" }.' };
const HIDE_LABEL: WidgetOptionContract = { name: 'hideLabel', expected: 'boolean', description: 'Hides the chart label (default true: the widget title names the chart).' };
const COLOR = 'palette slot 1 to 8';
const THRESHOLDS: WidgetOptionContract = { name: 'thresholds', expected: `array of at most 10 objects { above?: number, below?: number, tone: ${TONES.join(' | ')} } with above or below`, description: 'Tints the widget by value; the first matching threshold wins (both bounds exclusive).' };
const SERIES: WidgetOptionContract = { name: 'series', expected: `array of 1 to 8 objects { field: string (required), label?: string, color?: ${COLOR} }`, required: true, description: 'Value fields of the rows, one line or bar series each.' };
const fieldOption = (name: string, description: string, required = false): WidgetOptionContract => (required ? { name, expected: 'string of at most 128 characters (a field of the rows)', required: true, description } : { name, expected: 'string of at most 128 characters (a field of the rows)', description });

const OPTIONS: Readonly<Record<string, readonly WidgetOptionContract[]>> = {
  kpi: [
    FORMAT,
    { name: 'comparisonLabel', expected: 'string of at most 200 characters', description: 'Text after the change, for example "vs last month".' },
    { name: 'description', expected: 'string of at most 500 characters', description: 'Supporting text below the value.' },
    { name: 'trendColor', expected: COLOR, description: 'Color of the trend sparkline.' },
    THRESHOLDS,
    { name: 'deltaFormat', expected: `one of: ${DELTA_FORMATS.join(', ')}`, description: 'percent (default): relative change from previous; absolute: the difference in value units.' },
    { name: 'deltaMode', expected: `one of: ${DELTA_FORMATS.join(', ')}`, description: 'Older name of deltaFormat; prefer deltaFormat.' },
  ],
  'line-chart': [fieldOption('x', 'Field of the rows for the x axis.', true), SERIES, { name: 'area', expected: 'boolean', description: 'Fills the area below the lines.' }, FORMAT, HIDE_LABEL],
  'bar-chart': [
    fieldOption('category', 'Field of the rows for the categories.', true),
    SERIES,
    { name: 'orientation', expected: 'one of: vertical, horizontal', description: 'Bar direction (default vertical).' },
    { name: 'layout', expected: 'one of: grouped, stacked', description: 'Several series side by side or stacked (default grouped).' },
    FORMAT,
    HIDE_LABEL,
  ],
  'pie-chart': [fieldOption('label', 'Field of the rows for the slice labels.', true), fieldOption('value', 'Field of the rows for the slice values.', true), { name: 'donut', expected: 'boolean', description: 'Draws a donut.' }, FORMAT, HIDE_LABEL],
  gauge: [
    { name: 'min', expected: 'finite number', description: 'Scale start (default 0).' },
    { name: 'max', expected: 'finite number greater than min', description: 'Scale end (default 100).' },
    { name: 'target', expected: 'finite number', description: 'Target marker.' },
    { name: 'bands', expected: `array of at most 8 objects { to: number (required), label: string (required, at most 100 characters), color?: ${COLOR} }`, description: 'Colored ranges of the scale.' },
    FORMAT,
    HIDE_LABEL,
  ],
  sparkline: [fieldOption('field', 'Field of the rows when the rows input is mapped.'), { name: 'variant', expected: 'one of: line, bar', description: 'Default line.' }, { name: 'color', expected: COLOR, description: 'Color of the line or bars.' }, FORMAT],
  'bullet-chart': [fieldOption('label', 'Field of the rows for the measure labels.', true), fieldOption('value', 'Field of the rows for the values.', true), fieldOption('target', 'Field of the rows for the targets.'), FORMAT, HIDE_LABEL],
  table: [
    { name: 'columns', expected: `array of at most 30 objects { field: string (required), header?: string, type?: ${COLUMN_TYPES.join(' | ')}, currency?: ISO 4217 code }`, description: 'Columns; default: the first 12 fields of the first row.' },
    { name: 'pageSize', expected: 'integer from 5 to 200', description: 'Rows per page (default 10).' },
    { name: 'searchable', expected: 'boolean', description: 'Shows a search box.' },
    { name: 'selectable', expected: 'boolean', description: 'Single row selection, for interactions.' },
  ],
  list: [fieldOption('label', 'Field of the rows for the labels.', true), fieldOption('value', 'Field of the rows for the values.'), FORMAT, { name: 'selectable', expected: 'boolean', description: 'Labels become buttons that select the row, for interactions.' }],
  progress: [
    { name: 'min', expected: 'finite number', description: 'Start (default 0).' },
    { name: 'max', expected: 'finite number greater than min', description: 'Goal (default 100).' },
    { name: 'tone', expected: `one of: ${PROGRESS_TONES.join(', ')}`, description: 'Bar color (default default).' },
    { name: 'description', expected: 'string of at most 500 characters', description: 'Supporting text.' },
    THRESHOLDS,
  ],
  text: [{ name: 'text', expected: 'string of at most 2000 characters', required: true, description: 'The text; blank lines separate paragraphs.' }],
};

/** Every built-in widget type by its registered name, with its complete contract. */
export const builtInWidgetContracts: Readonly<Record<string, BuiltInWidgetContract>> = Object.freeze(
  Object.fromEntries(Object.entries(builtInWidgetCatalog).map(([name, entry]) => [name, { ...entry, options: OPTIONS[name] ?? [] }])),
);

export { builtInWidgetTypes } from './checks.js';
