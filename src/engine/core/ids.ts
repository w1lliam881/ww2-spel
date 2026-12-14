/** Plain code-unit ordering; locale-independent so results are deterministic everywhere. */
export const compareIds = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
