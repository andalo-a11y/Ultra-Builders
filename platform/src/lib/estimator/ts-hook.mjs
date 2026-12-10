// Test helper: lets `node --experimental-strip-types` load this folder's TypeScript files, which import each other
// without the ".ts" ending (the Next build resolves those). Used by the estimator unit tests:
//   import { register } from "node:module"; register("./ts-hook.mjs", import.meta.url);
export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context);
  } catch (e) {
    if (/^\.\.?\//.test(specifier) && !/\.[cm]?[jt]s$/.test(specifier)) return next(specifier + ".ts", context);
    throw e;
  }
}
