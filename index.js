// DeepSeek Harness plugin entry point.
// Everything is a plugin: this module registers six memory tools on ctx.tools.
import os from 'node:os';
import path from 'node:path';
import { registerTools } from './src/tools.js';

export const name = 'dsh-cue-memory';
export const inject = ['tools'];

export function apply(ctx, config = {}) {
  const dir = config.dir || path.join(os.homedir(), '.dsh', 'dsh-cue-memory');
  const runtime = registerTools(ctx, { ...config, dir });
  // Registrations made through ctx.tools are cleaned up by Cordis. If the
  // host exposes ctx.effect, register the explicit disposer as well.
  if (typeof ctx.effect === 'function') {
    ctx.effect(() => runtime.dispose);
  }
  return runtime.dispose;
}
