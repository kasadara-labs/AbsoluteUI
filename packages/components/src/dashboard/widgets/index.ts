/**
 * @absoluteui/components/dashboard/widgets (R18-4): built-in widget types on top of existing components.
 * A separate entry point so dashboards only bundle the components they use: import the types you need,
 * or call `registerBuiltInWidgets()` for all of them.
 */
import { BarChart, type BarChartOptions } from '../../bar-chart/bar-chart.js';
import { BulletChart, type BulletChartOptions } from '../../bullet-chart/bullet-chart.js';
import { DataTable } from '../../data-table/data-table.js';
import type { DataTableOptions } from '../../data-table/options.js';
import type { DataTableColumn } from '../../data-table/model.js';
import { Gauge, type GaugeOptions } from '../../gauge/gauge.js';
import { LineChart, type LineChartOptions } from '../../line-chart/line-chart.js';
import { PieChart, type PieChartOptions } from '../../pie-chart/pie-chart.js';
import { ProgressBar, type ProgressBarOptions } from '../../progress-bar/progress-bar.js';
import { Sparkline, type SparklineOptions } from '../../sparkline/sparkline.js';
import { StatCard, type StatCardOptions } from '../../stat-card/stat-card.js';
import type { ChartSeries } from '../../internal/chart/model.js';
import type { JsonObject } from '../definition.js';
import { defaultWidgetRegistry, type WidgetContext, type WidgetData, type WidgetInstance, type WidgetRegistry, type WidgetType } from '../registry.js';
import { field, OptionReader, rowsOf, toNumber, toText } from './options.js';
import {
  BAR_KEYS,
  BULLET_KEYS,
  builtInWidgetCatalog,
  columnSpecs,
  gaugeBands,
  GAUGE_KEYS,
  kpiDeltaFormat,
  KPI_KEYS,
  LINE_KEYS,
  LIST_KEYS,
  PIE_KEYS,
  PROGRESS_KEYS,
  PROGRESS_TONES,
  readThresholds,
  seriesSpec,
  SPARK_KEYS,
  TABLE_KEYS,
  type ColumnSpec,
  type SeriesSpec,
  type Threshold,
  type Tone,
} from './checks.js';

/** The catalog fields and option check of a built-in type (one source with the DOM-free checks). */
function contract(name: string): Omit<WidgetType, 'create'> {
  const c = builtInWidgetCatalog[name];
  if (c === undefined) throw new Error(`Unknown built-in widget ${name}`);
  return { label: c.label, description: c.description, category: c.category, defaultSize: c.defaultSize, inputs: c.inputs, optionFields: c.optionFields, checkOptions: c.checkOptions };
}

/** The first matching threshold wins: `above` is exclusive, `below` is exclusive. */
export function toneFor(value: number | null, thresholds: readonly Threshold[] | undefined): Tone | null {
  if (value === null) return null;
  for (const t of thresholds ?? []) {
    if ((t.above === undefined || value > t.above) && (t.below === undefined || value < t.below)) return t.tone;
  }
  return null;
}

function setTone(context: WidgetContext, tone: Tone | null): void {
  const host = context.body.closest<HTMLElement>('.aui-dashboard-widget');
  if (!host) return;
  if (tone === null) delete host.dataset.auiTone;
  else host.dataset.auiTone = tone;
}

/* ------------------------------------------------------------------ helpers */

function mount(context: WidgetContext, className: string): HTMLDivElement {
  const el = context.body.ownerDocument.createElement('div');
  el.className = className;
  context.body.replaceChildren(el);
  return el;
}

/** Creates the component on first update and calls its update() afterwards. */
const CHART_MIN = 120;
const CHART_MAX = 2000;
const CHART_DEFAULT = 300;

/**
 * Creates the component on first update and calls its update() afterwards. With `fit`, the chart's
 * plot height follows the widget body (its legend, labels, and table toggle are measured and subtracted),
 * so charts fill the widget without overflowing it, and resizing the widget resizes the chart.
 */
function lazy<O extends object>(context: WidgetContext, className: string, create: (host: HTMLElement, options: O) => { update(o: O): void; destroy(): void }, build: (d: WidgetData) => O, fit = false): WidgetInstance {
  let component: { update(o: O): void; destroy(): void } | null = null;
  let host: HTMLDivElement | null = null;
  let options: O | null = null;
  let height = CHART_DEFAULT;
  let observer: ResizeObserver | null = null;
  const sized = (o: O): O => (fit ? { ...o, height } : o);
  /** One or two measuring passes: the plot gets the body height minus everything else the chart draws. */
  const fitHeight = (pass = 0): void => {
    if (!fit || !component || !host || !options || pass > 1) return;
    const available = context.body.clientHeight;
    if (available <= 0) return;
    const extra = Math.max(0, host.scrollHeight - height);
    const next = Math.round(Math.min(CHART_MAX, Math.max(CHART_MIN, available - extra)));
    if (Math.abs(next - height) < 2) return;
    height = next;
    component.update(sized(options));
    fitHeight(pass + 1);
  };
  return {
    update(d) {
      options = build(d);
      if (component) component.update(sized(options));
      else {
        host = mount(context, className);
        component = create(host, sized(options));
        if (fit && typeof ResizeObserver !== 'undefined') {
          observer = new ResizeObserver(() => {
            fitHeight();
          });
          observer.observe(context.body);
        }
      }
      fitHeight();
    },
    destroy() {
      observer?.disconnect();
      observer = null;
      component?.destroy();
      component = null;
      host = null;
      context.body.replaceChildren();
    },
  };
}

function seriesFrom(rows: readonly Readonly<Record<string, unknown>>[], spec: readonly SeriesSpec[]): ChartSeries[] {
  return spec.map((s, i) => {
    const out: ChartSeries = { id: `s${String(i)}-${s.field}`, label: s.label, values: rows.map((row) => toNumber(field(row, s.field))) };
    if (s.color !== undefined) out.color = s.color;
    return out;
  });
}

function withFormat<T extends object>(target: T, format: Intl.NumberFormatOptions | undefined): T {
  return format === undefined ? target : { ...target, valueFormat: format };
}

/* ------------------------------------------------------------------ KPI */


export const kpiWidget: WidgetType = {
  ...contract('kpi'),
  create(context) {
    return lazy(context, 'aui-dashboard-kpi', (h, o: StatCardOptions) => StatCard.create(h, o), (d) => {
      const r = new OptionReader(d.options, KPI_KEYS);
      const raw = d.inputs.value;
      const value = typeof raw === 'string' && toNumber(raw) === null ? raw : toNumber(raw);
      setTone(context, toneFor(typeof value === 'number' ? value : null, readThresholds(r)));
      const o: StatCardOptions = { label: context.definition.title, value };
      const format = r.format();
      if (format) o.valueFormat = format;
      const previous = toNumber(d.inputs.previous);
      if (previous !== null) o.previous = previous;
      const delta = toNumber(d.inputs.delta);
      if (delta !== null) o.delta = delta;
      const trend = d.inputs.trend;
      if (Array.isArray(trend)) o.trend = trend.map(toNumber);
      const comparison = r.string('comparisonLabel');
      if (comparison) o.comparisonLabel = comparison;
      const description = r.string('description', 500);
      if (description) o.description = description;
      const color = r.color('trendColor');
      if (color) o.trendColor = color;
      const deltaFormat = kpiDeltaFormat(r);
      if (deltaFormat) o.deltaFormat = deltaFormat;
      return o;
    });
  },
};

/* ------------------------------------------------------------------ line and bar */


export const lineChartWidget: WidgetType = {
  ...contract('line-chart'),
  create(context) {
    return lazy(context, 'aui-dashboard-chart', (h, o: LineChartOptions) => LineChart.create(h, o), (d) => {
      const r = new OptionReader(d.options, LINE_KEYS);
      const rows = rowsOf(d.data, d.inputs);
      const x = r.string('x', 128, true) ?? '';
      return withFormat<LineChartOptions>({ label: context.definition.title, hideLabel: r.boolean('hideLabel') ?? true, x: rows.map((row) => toText(field(row, x))), series: seriesFrom(rows, seriesSpec(r) ?? []), area: r.boolean('area') ?? false }, r.format());
    }, true);
  },
};


export const barChartWidget: WidgetType = {
  ...contract('bar-chart'),
  create(context) {
    return lazy(context, 'aui-dashboard-chart', (h, o: BarChartOptions) => BarChart.create(h, o), (d) => {
      const r = new OptionReader(d.options, BAR_KEYS);
      const rows = rowsOf(d.data, d.inputs);
      const category = r.string('category', 128, true) ?? '';
      return withFormat<BarChartOptions>(
        {
          label: context.definition.title,
          hideLabel: r.boolean('hideLabel') ?? true,
          categories: rows.map((row) => toText(field(row, category))),
          series: seriesFrom(rows, seriesSpec(r) ?? []),
          orientation: r.oneOf('orientation', ['vertical', 'horizontal'] as const) ?? 'vertical',
          layout: r.oneOf('layout', ['grouped', 'stacked'] as const) ?? 'grouped',
        },
        r.format(),
      );
    }, true);
  },
};

/* ------------------------------------------------------------------ pie */


export const pieChartWidget: WidgetType = {
  ...contract('pie-chart'),
  create(context) {
    return lazy(context, 'aui-dashboard-chart', (h, o: PieChartOptions) => PieChart.create(h, o), (d) => {
      const r = new OptionReader(d.options, PIE_KEYS);
      const rows = rowsOf(d.data, d.inputs);
      const label = r.string('label', 128, true) ?? '';
      const value = r.string('value', 128, true) ?? '';
      return withFormat<PieChartOptions>({ label: context.definition.title, hideLabel: r.boolean('hideLabel') ?? true, donut: r.boolean('donut') ?? false, slices: rows.map((row, i) => ({ id: `p${String(i)}`, label: toText(field(row, label)), value: toNumber(field(row, value)) })) }, r.format());
    }, true);
  },
};

/* ------------------------------------------------------------------ gauge */


export const gaugeWidget: WidgetType = {
  ...contract('gauge'),
  create(context) {
    return lazy(context, 'aui-dashboard-gauge', (h, o: GaugeOptions) => Gauge.create(h, o), (d) => {
      const r = new OptionReader(d.options, GAUGE_KEYS);
      const o: GaugeOptions = { label: context.definition.title, hideLabel: r.boolean('hideLabel') ?? true, value: toNumber(d.inputs.value) };
      const min = r.number('min');
      const max = r.number('max');
      const target = r.number('target');
      const bands = gaugeBands(r);
      const format = r.format();
      if (min !== undefined) o.min = min;
      if (max !== undefined) o.max = max;
      if (target !== undefined) o.target = target;
      if (bands && bands.length > 0) o.bands = bands;
      if (format) o.valueFormat = format;
      return o;
    });
  },
};

/* ------------------------------------------------------------------ sparkline */


export const sparklineWidget: WidgetType = {
  ...contract('sparkline'),
  create(context) {
    return lazy(context, 'aui-dashboard-sparkline', (h, o: SparklineOptions) => Sparkline.create(h, o), (d) => {
      const r = new OptionReader(d.options, SPARK_KEYS);
      const f = r.string('field', 128);
      const direct = d.inputs.values;
      const values = Array.isArray(direct) ? direct.map(toNumber) : f !== undefined ? rowsOf(d.data, d.inputs).map((row) => toNumber(field(row, f))) : Array.isArray(d.data) ? d.data.map(toNumber) : [];
      const o: SparklineOptions = { label: context.definition.title, values, variant: r.oneOf('variant', ['line', 'bar'] as const) ?? 'line' };
      const color = r.color('color');
      const format = r.format();
      if (color) o.color = color;
      if (format) o.valueFormat = format;
      return o;
    });
  },
};

/* ------------------------------------------------------------------ bullet */


export const bulletChartWidget: WidgetType = {
  ...contract('bullet-chart'),
  create(context) {
    return lazy(context, 'aui-dashboard-chart', (h, o: BulletChartOptions) => BulletChart.create(h, o), (d) => {
      const r = new OptionReader(d.options, BULLET_KEYS);
      const rows = rowsOf(d.data, d.inputs);
      const label = r.string('label', 128, true) ?? '';
      const value = r.string('value', 128, true) ?? '';
      const target = r.string('target', 128);
      return withFormat<BulletChartOptions>(
        {
          label: context.definition.title,
          hideLabel: r.boolean('hideLabel') ?? true,
          measures: rows.map((row, i) => {
            const t = target === undefined ? null : toNumber(field(row, target));
            return t === null ? { id: `m${String(i)}`, label: toText(field(row, label)), value: toNumber(field(row, value)) } : { id: `m${String(i)}`, label: toText(field(row, label)), value: toNumber(field(row, value)), target: t };
          }),
        },
        r.format(),
      );
    }, true);
  },
};

/* ------------------------------------------------------------------ table */

type TableRow = Readonly<Record<string, unknown>>;

export const tableWidget: WidgetType = {
  ...contract('table'),
  create(context) {
    const ids = new WeakMap<object, string>();
    let rows: readonly TableRow[] = [];
    let table: DataTable<TableRow> | null = null;
    const build = (d: WidgetData): DataTableOptions<TableRow> => {
      const r = new OptionReader(d.options, TABLE_KEYS);
      rows = rowsOf(d.data, d.inputs);
      rows.forEach((row, i) => ids.set(row, String(i)));
      const specs: ColumnSpec[] = columnSpecs(r) ?? Object.keys(rows[0] ?? {}).slice(0, 12).map((f) => ({ field: f, header: f }));
      const columns: DataTableColumn<TableRow>[] = specs.map((s, i) => {
        const col: DataTableColumn<TableRow> = { id: `c${String(i)}`, header: s.header, accessor: (row) => field(row, s.field), sortable: true };
        if (s.type) col.type = s.type;
        if (s.currency) col.currency = s.currency;
        return col;
      });
      const size = r.number('pageSize') ?? 10;
      const o: DataTableOptions<TableRow> = { caption: context.definition.title, hideCaption: true, columns, rows, rowId: (row) => ids.get(row) ?? '', pageSize: size };
      if (r.boolean('searchable') === true) o.searchable = true;
      if (r.boolean('selectable') === true) o.selection = 'single';
      return o;
    };
    return {
      update(d) {
        const o = build(d);
        if (table) table.update(o);
        else {
          const host = mount(context, 'aui-dashboard-table');
          table = DataTable.create(host, o);
          host.addEventListener('aui-selection-change', (e) => {
            const detail = (e as CustomEvent<{ selected?: readonly string[] }>).detail;
            const id = detail.selected?.[0];
            const row = rows.find((r) => ids.get(r) === id);
            if (row) context.select(JSON.parse(JSON.stringify(row)) as JsonObject);
          });
        }
      },
      destroy() {
        table?.destroy();
        table = null;
        context.body.replaceChildren();
      },
    };
  },
};

/* ------------------------------------------------------------------ list */


export const listWidget: WidgetType = {
  ...contract('list'),
  create(context) {
    return {
      update(d) {
        const r = new OptionReader(d.options, LIST_KEYS);
        const doc = context.body.ownerDocument;
        const label = r.string('label', 128, true) ?? '';
        const value = r.string('value', 128);
        const nf = new Intl.NumberFormat(context.locale, r.format() ?? {});
        const selectable = r.boolean('selectable') === true;
        const list = doc.createElement('ol');
        list.className = 'aui-dashboard-list';
        for (const row of rowsOf(d.data, d.inputs).slice(0, 100)) {
          const item = doc.createElement('li');
          item.className = 'aui-dashboard-list__item';
          const name = doc.createElement(selectable ? 'button' : 'span');
          name.className = 'aui-dashboard-list__label';
          name.textContent = toText(field(row, label));
          if (name instanceof HTMLButtonElement) {
            name.type = 'button';
            name.addEventListener('click', () => {
              context.select(JSON.parse(JSON.stringify(row)) as JsonObject);
            });
          }
          item.append(name);
          if (value !== undefined) {
            const v = doc.createElement('span');
            v.className = 'aui-dashboard-list__value';
            const n = toNumber(field(row, value));
            v.textContent = n === null ? toText(field(row, value)) : nf.format(n);
            item.append(v);
          }
          list.append(item);
        }
        context.body.replaceChildren(list);
      },
      destroy() {
        context.body.replaceChildren();
      },
    };
  },
};

/* ------------------------------------------------------------------ progress */


export const progressWidget: WidgetType = {
  ...contract('progress'),
  create(context) {
    return lazy(context, 'aui-dashboard-progress', (h, o: ProgressBarOptions) => ProgressBar.create(h, o), (d) => {
      const r = new OptionReader(d.options, PROGRESS_KEYS);
      const value = toNumber(d.inputs.value);
      setTone(context, toneFor(value, readThresholds(r)));
      const o: ProgressBarOptions = { label: context.definition.title, value, tone: r.oneOf('tone', PROGRESS_TONES) ?? 'default' };
      const min = r.number('min');
      const max = r.number('max');
      const description = r.string('description', 500);
      if (min !== undefined) o.min = min;
      if (max !== undefined) o.max = max;
      if (description) o.description = description;
      return o;
    });
  },
};

/* ------------------------------------------------------------------ text */

export const textWidget: WidgetType = {
  ...contract('text'),
  create(context) {
    return {
      update(d) {
        const text = typeof d.options.text === 'string' ? d.options.text : '';
        const doc = context.body.ownerDocument;
        const paragraphs = text.split(/\n\s*\n/).filter((p) => p.trim() !== '').map((p) => {
          const el = doc.createElement('p');
          el.className = 'aui-dashboard-text';
          el.textContent = p;
          return el;
        });
        context.body.replaceChildren(...paragraphs);
      },
      destroy() {
        context.body.replaceChildren();
      },
    };
  },
};

/** Every built-in type by its registered name. */
export const builtInWidgets: Readonly<Record<string, WidgetType>> = Object.freeze({
  kpi: kpiWidget,
  'line-chart': lineChartWidget,
  'bar-chart': barChartWidget,
  'pie-chart': pieChartWidget,
  gauge: gaugeWidget,
  sparkline: sparklineWidget,
  'bullet-chart': bulletChartWidget,
  table: tableWidget,
  list: listWidget,
  progress: progressWidget,
  text: textWidget,
});

/** Registers every built-in widget type (default registry unless one is given). */
export function registerBuiltInWidgets(registry: WidgetRegistry = defaultWidgetRegistry): void {
  for (const [name, type] of Object.entries(builtInWidgets)) registry.register(name, type);
}

export type { JsonObject };
