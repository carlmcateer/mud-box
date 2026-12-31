/** Build date (YYYY-MM-DD), injected by vite.config.ts. */
declare const __BUILD_DATE__: string
/** True in the preview of the next version (see vite.config.ts). */
declare const __PREVIEW__: boolean
declare module 'occt-import-js' {
  import type { StepReader } from './import/mesh'
  const load: (options: { locateFile: (path: string) => string }) => Promise<StepReader>
  export default load
}
