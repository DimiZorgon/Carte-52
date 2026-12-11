import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node22',
  noExternal: ['@carte52/shared'],
  sourcemap: true,
  clean: true,
  splitting: false,
});
