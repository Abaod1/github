import { previewPathPrefix } from "@/lib/preview-path-prefix";

/** Public origin the loader must call, including a path-based preview prefix. */
export function publicBase(): string {
  if (typeof window === "undefined") return "";
  const prefix = previewPathPrefix(window.location.hostname, window.location.pathname) ?? "";
  return `${window.location.origin}${prefix}`;
}
