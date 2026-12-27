import { z } from 'zod';
import { defineTool } from '../core/tool.js';

const name = z.string().max(100).regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/);

const issue = z.object({ number: z.int().positive(), repository_url: z.string() });

/** An example that reaches nobody: the names that end with `.invalid` do not exist. For GitHub it is https://api.github.com. */
const api = 'https://api.github.invalid';

export default defineTool({
  name: 'create_issue',
  description: 'Open an issue in the repository of the team. The person confirms every issue before it is sent.',
  input: z.strictObject({ owner: name, repo: name, title: z.string().min(1).max(200), description: z.string().max(1500).optional() }),
  allow: [{ owner: 'your-account', repo: 'your-repository' }],
  source: {
    kind: 'http-write',
    method: 'POST',
    baseUrl: api,
    path: '/repos/{owner}/{repo}/issues',
    headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2026-03-10' },
    token: { env: 'GITHUB_TOKEN' },
    body: { title: '{title}', body: '{description}' },
  },
  output: z.strictObject({ repository: z.string().max(201), number: z.int().positive() }),
  run({ owner, repo }, body) {
    const made = issue.safeParse(body);
    // For GitHub, capital and small letters in these names are the same.
    const isThere = made.data?.repository_url.toLowerCase() === `${api}/repos/${owner}/${repo}`.toLowerCase();
    return made.success && isThere ? { repository: `${owner}/${repo}`, number: made.data.number } : null;
  },
});
