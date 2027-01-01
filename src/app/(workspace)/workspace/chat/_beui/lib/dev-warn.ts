/**
 * `console.warn` in development only. Reading `process.env.NODE_ENV` straight
 * throws where `process` doesn't exist, such as app source in Vite dev, so
 * check for it first. Bundlers that replace `process.env.NODE_ENV` still
 * drop the warning from production builds.
 */
export function devWarn(...args: unknown[]) {
  if (typeof process === "undefined" || process.env.NODE_ENV === "production") return;
  console.warn(...args);
}
