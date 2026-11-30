/**
 * Error model (SPEC section 27). Messages never include user-supplied values (section 14.4, section 6.4).
 */

export type ErrorCategory = 'configuration' | 'validation' | 'runtime' | 'failure';

export type DiagnosticsMode = 'production' | 'development';

let diagnosticsMode: DiagnosticsMode = 'production';

/** @internal Set by the configuration engine. */
export function setDiagnosticsMode(mode: DiagnosticsMode): void {
  diagnosticsMode = mode;
}

export function getDiagnosticsMode(): DiagnosticsMode {
  return diagnosticsMode;
}

export interface ErrorDetails {
  /** Component name, e.g. "dialog". */
  readonly component?: string;
  /** Property path, e.g. "components.dialog.closeOnEscape". */
  readonly property?: string;
  /** Human-readable expected contract, e.g. "boolean". Never contains the received value. */
  readonly expected?: string;
  /** Remediation guidance shown in development diagnostics. */
  readonly remediation?: string;
}

export class AbsoluteUIError extends Error {
  override readonly name = 'AbsoluteUIError';
  readonly category: ErrorCategory;
  readonly code: string;
  readonly details: ErrorDetails;

  constructor(category: ErrorCategory, code: string, summary: string, details: ErrorDetails = {}) {
    super(formatMessage(code, summary, details));
    this.category = category;
    this.code = code;
    this.details = Object.freeze({ ...details });
    // `readonly` is also enforced at runtime (GitHub issue #18): handlers can trust name, category, and code.
    // Match errors by `code` (or `instanceof AbsoluteUIError` / name 'AbsoluteUIError'), never by the
    // constructor name, which minification changes.
    for (const key of ['name', 'category', 'code', 'details'] as const) {
      Object.defineProperty(this, key, { value: this[key], writable: false, enumerable: true, configurable: false });
    }
  }
}

function formatMessage(code: string, summary: string, details: ErrorDetails): string {
  const parts = [`[AbsoluteUI ${code}] ${summary}`];
  if (details.property !== undefined) parts.push(`Property: ${details.property}.`);
  if (details.expected !== undefined) parts.push(`Expected: ${details.expected}.`);
  if (diagnosticsMode === 'development') {
    if (details.component !== undefined) parts.push(`Component: ${details.component}.`);
    if (details.remediation !== undefined) parts.push(`Fix: ${details.remediation}`);
  }
  return parts.join(' ');
}

/**
 * @internal Used by the component factories. Checks the arguments of a factory such as `TextInput.create(host, options)` (GitHub issue #16),
 * so `null`, `undefined`, or a non-element host throw a classifiable AbsoluteUIError instead of a native
 * TypeError. Elements from other documents and frames pass (checked by node type, not `instanceof`).
 */
export function assertFactoryArguments(component: string, hostName: string, host: unknown, options: unknown, optionsRequired: boolean): void {
  if (typeof host !== 'object' || host === null || (host as { nodeType?: unknown }).nodeType !== 1) {
    throw configurationError('ARG_INVALID_HOST', 'Invalid factory argument.', { component, property: hostName, expected: 'an Element' });
  }
  if (options === undefined && !optionsRequired) return;
  if (typeof options !== 'object' || options === null || Array.isArray(options)) {
    throw configurationError('ARG_INVALID_OPTIONS', 'Invalid factory argument.', { component, property: 'options', expected: optionsRequired ? 'an options object' : 'an options object or undefined' });
  }
}

export function configurationError(code: string, summary: string, details?: ErrorDetails): AbsoluteUIError {
  return new AbsoluteUIError('configuration', code, summary, details);
}

export function validationError(code: string, summary: string, details?: ErrorDetails): AbsoluteUIError {
  return new AbsoluteUIError('validation', code, summary, details);
}

export function runtimeError(code: string, summary: string, details?: ErrorDetails): AbsoluteUIError {
  return new AbsoluteUIError('runtime', code, summary, details);
}
