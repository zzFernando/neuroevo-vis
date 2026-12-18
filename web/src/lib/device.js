export const compactRendering = globalThis.matchMedia?.("(width < 1024px), (pointer: coarse)");
// Layout breakpoint (Tailwind lg): below it the run controls are in a sheet.
export const wideLayout = globalThis.matchMedia?.("(min-width: 1024px)");
