import { build } from 'rolldown';

await build({
  input: 'server/index.ts',
  platform: 'node',
  external: id => !id.startsWith('.') && !id.startsWith('/') && !/^[A-Za-z]:/.test(id),
  output: { file: 'server/index.production.mjs', format: 'esm' }
});
