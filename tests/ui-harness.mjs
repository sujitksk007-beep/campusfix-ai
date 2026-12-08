// Compatibility entry point. The former standalone Webpack harness duplicated
// Next.js internals and emitted Node-only process references into browser code.
// Use the real production Next.js build/runtime for browser tests instead.
await import("./next-browser.mjs");
