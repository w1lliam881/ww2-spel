declare module 'mapshaper' {
  /** Runs mapshaper commands on in-memory input files; resolves to the `-o` outputs keyed by file name. */
  export function applyCommands(commands: string, input?: Record<string, unknown>): Promise<Record<string, Buffer | string>>;
  const mapshaper: { applyCommands: typeof applyCommands };
  export default mapshaper;
}
