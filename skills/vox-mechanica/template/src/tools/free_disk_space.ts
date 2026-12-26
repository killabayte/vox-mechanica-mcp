import { z } from 'zod';
import { defineTool } from '../core/tool.js';

const path = z.string().max(200).regex(/^\/[A-Za-z0-9._\/ -]*$/);

/** The line of `df -P`: name, size, used, available, capacity, mount point. */
const line = /\s\d+\s+\d+\s+(\d+)\s+\d+%\s+(\/.*)$/;

export default defineTool({
  name: 'free_disk_space',
  description: 'Find out how much space is free on a disk of this computer, by its mount point, for example /.',
  input: z.strictObject({ path }),
  allow: [{ path: '/' }],
  source: { kind: 'command', program: 'df', args: ['-Pk', '{path}'], format: 'text' },
  output: z.strictObject({ path, freeGiB: z.number().min(0) }),
  run({ path }, output) {
    const [, free, mount] = line.exec(String(output).trimEnd()) ?? [];
    return mount === path ? { path, freeGiB: Math.round(Number(free) / 1024 / 1024) } : null;
  },
});
