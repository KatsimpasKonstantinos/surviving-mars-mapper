// Lets Node find the app's modules, which import each other without their endings:
//     node --import ./scripts/colonyMaps/hooks.mjs scripts/colonyMaps/run.ts
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

const isFile = (url) => existsSync(fileURLToPath(url));

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('.') && context.parentURL && !/\.\w+$/.test(specifier)) {
      const url = new URL(specifier, context.parentURL).href;
      const ending = ['.ts', '.tsx', '/index.ts'].find((end) => isFile(new URL(url + end)));
      if (ending) return next(url + ending, context);
    }
    return next(specifier, context);
  },
});
