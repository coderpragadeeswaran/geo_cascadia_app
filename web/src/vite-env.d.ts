/// <reference types="vite/client" />

/** D75: the version stamp baked in by vite.config.ts (the build fails when git can't be read) */
declare const __BUILD__: { version: string; hash: string; branch: string; dirty: boolean; built_at: string }
