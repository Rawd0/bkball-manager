import { defineConfig } from 'vitest/config';

// Las pruebas de temporadas completas tardan unos segundos; en los equipos de GitHub van más lentas.
export default defineConfig({
  test: { testTimeout: 120_000 },
});
