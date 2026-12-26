import { z } from 'zod';
import { defineTool } from '../core/tool.js';

const name = z.string().max(100).regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/);
/** A tag without white space, so that it cannot carry a sentence. */
const tag = z.string().max(128).regex(/^[A-Za-z0-9][A-Za-z0-9._+\/-]*$/);

const release = z.object({ tag_name: tag, draft: z.literal(false), prerelease: z.literal(false) });

export default defineTool({
  name: 'latest_release',
  description: 'Find the tag of the latest published release of a GitHub repository.',
  input: z.strictObject({ owner: name, repo: name }),
  allow: [
    { owner: 'cli', repo: 'cli' },
    { owner: 'astral-sh', repo: 'uv' },
  ],
  source: {
    kind: 'http-get',
    baseUrl: 'https://api.github.com',
    path: '/repos/{owner}/{repo}/releases/latest',
    headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2026-03-10' },
  },
  output: z.strictObject({ repository: z.string().max(201), tag }),
  run({ owner, repo }, body) {
    const found = release.safeParse(body);
    return found.success ? { repository: `${owner}/${repo}`, tag: found.data.tag_name } : null;
  },
});
