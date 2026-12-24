import { DEBUG_PREFIX } from "./constants";

const isDev = import.meta.env.DEV;

function formatMessage(...args: unknown[]): unknown[] {
  if (args.length === 0) return [DEBUG_PREFIX];
  const first = args[0];
  if (typeof first === "string" && first.startsWith(DEBUG_PREFIX)) {
    return args;
  }
  return [DEBUG_PREFIX, ...args];
}

export const log = {
  log(...args: unknown[]): void {
    if (isDev) {
      console.log(...formatMessage(...args));
    }
  },

  warn(...args: unknown[]): void {
    if (isDev) {
      console.warn(...formatMessage(...args));
    }
  },

  error(...args: unknown[]): void {
    console.error(...formatMessage(...args));
  },

  info(...args: unknown[]): void {
    if (isDev) {
      console.info(...formatMessage(...args));
    }
  },
};
