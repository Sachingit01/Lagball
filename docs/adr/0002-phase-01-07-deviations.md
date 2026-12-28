# ADR 0002: Deviations in Phases 01 to 07

Status: accepted with the approval of Phases 01 to 07. Date: 2026-12-28.

| Plan | Built | Reason | Cost to change |
| --- | --- | --- | --- |
| shadcn/Radix | Native `<dialog>`, `confirm`, form controls | Fewer dependencies, accessible by default | Low |
| Managed browser download and custom path | Installed Google Chrome only | Avoids a large download and an update channel | Medium |
| Browser-level CDP tracing | Page session, renderer main thread | Browser-level traces lack the frame tree (ADR 0001) | Medium |
| Flattened multi-target attach | Frames and workers are listed, not instrumented | Single-page scope | Medium to high |
| SQL metric samples | JSON artifact, saved every 5 s and at stop | One reader, whole-session loads | Medium |
| cdp-client package | Playwright `CDPSession` | Covers the scope | Low |
