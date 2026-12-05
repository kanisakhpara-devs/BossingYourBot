// occt-import-js ships no types. We only use the default export's factory; results are typed in step.ts.
declare module 'occt-import-js' {
  const factory: (opts?: unknown) => Promise<{
    ReadStepFile(data: Uint8Array, params: unknown): unknown;
  }>;
  export default factory;
}
