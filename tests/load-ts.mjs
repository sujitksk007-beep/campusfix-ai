import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = fileURLToPath(new URL("../", import.meta.url));
process.env.APP_URL ??= "http://localhost:3000";

/** Compile application TS in memory for node:test. Overrides isolate real network/auth dependencies. */
export function loadTs(relativePath, overrides = {}) {
  const cache = new Map();
  function load(filename) {
    if (cache.has(filename)) return cache.get(filename).exports;
    const loadedModule = { exports: {} }; cache.set(filename, loadedModule);
    const nativeRequire = createRequire(filename);
    function requireModule(specifier) {
      if (specifier === "server-only" && !Object.hasOwn(overrides, "server-only")) return {};
      if (Object.hasOwn(overrides, specifier)) return overrides[specifier];
      if (specifier.startsWith(".") || specifier.startsWith("@/")) {
        const base = specifier.startsWith("@/") ? path.resolve(root, specifier.slice(2)) : path.resolve(path.dirname(filename), specifier);
        for (const candidate of [base, `${base}.ts`, path.join(base, "index.ts")]) {
          if (fs.existsSync(candidate) && fs.statSync(candidate).isFile() && candidate.endsWith(".ts")) return load(candidate);
        }
      }
      return nativeRequire(specifier);
    }
    const { outputText } = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
      fileName: filename,
    });
    new Function("require", "module", "exports", "__filename", "__dirname", outputText)(requireModule, loadedModule, loadedModule.exports, filename, path.dirname(filename));
    return loadedModule.exports;
  }
  return load(path.resolve(root, relativePath));
}
