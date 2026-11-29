# @absoluteui/core

The foundation every AbsoluteUI component builds on, available to applications too: one validated configuration, exact date and time-zone values, recurrence rules, localized formatting, safe HTML, and a shared error model.

## What's in the package

- **Configuration**: global and per-component settings (locale, time zone, theme, density, animation) with validation, live change notifications, and component defaults.
- **Dates and time zones**: plain dates, times, date-times, year-months, and quarters; instants and zoned date-times; time-zone conversion with daylight-saving gap and overlap handling.
- **Recurrence**: RFC 5545 recurrence rules: build, parse, serialize, expand to dates, and describe in words.
- **Internationalization**: translated messages with locale fallbacks, text direction, first day of the week, and number, currency, date, and time-zone formatting.
- **Sanitization**: an allow-list HTML sanitizer that works with Trusted Types.
- **Errors and diagnostics**: the `AbsoluteUIError` model with stable codes, and the diagnostics mode.
- **DOM helpers**: unique ids, typed event dispatch, disposable listener groups, and node release hooks.

## Browser support

Chrome 116, Edge 116, Firefox 125, Safari (macOS) 17, Safari (iOS and iPadOS) 18.3, or later. Details: [Browser support](https://aui.kasadara.com/docs/quality/browser-support/).

## Documentation

Full documentation: [aui.kasadara.com/docs/api/core/](https://aui.kasadara.com/docs/api/core/)

## License

Licensed under the [Apache License 2.0](https://aui.kasadara.com/license/). Copyright (c) 2026 Kasadara Technology Solutions Pvt Ltd; see the LICENSE and NOTICE files in this package. AbsoluteUI is open source, Kasadara's contribution to the open-source community; the source is at https://github.com/kasadara-labs/AbsoluteUI. Report vulnerabilities as described in the [Security Policy](https://aui.kasadara.com/security/).
