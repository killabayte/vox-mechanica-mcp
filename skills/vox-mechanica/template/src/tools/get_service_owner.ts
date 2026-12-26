import { z } from 'zod';
import { defineTool } from '../core/tool.js';

const service = z.string().max(63).regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/);
const team = z.string().max(63).regex(/^[A-Za-z0-9]+(?:[._-][A-Za-z0-9]+)*$/);

const component = z.object({
  kind: z.literal('Component'),
  metadata: z.object({ namespace: z.literal('default'), name: z.string() }),
  relations: z.array(z.object({ type: z.string(), targetRef: z.string() })),
});

export default defineTool({
  name: 'get_service_owner',
  description: 'Find the team that owns a service in the Backstage catalog, by the exact name of the service.',
  input: z.strictObject({ service }),
  allow: [{ service: 'checkout' }, { service: 'ledger' }],
  source: {
    kind: 'http-get',
    baseUrl: 'https://catalog.example.org/api/catalog',
    path: '/entities/by-name/component/default/{service}',
    token: { env: 'BACKSTAGE_TOKEN' },
  },
  output: z.strictObject({ service, ownerTeam: team }),
  run({ service }, body) {
    const found = component.safeParse(body);
    if (!found.success || found.data.metadata.name !== service) return null;
    // Exactly one owner, and it is a group. A person is never returned.
    const owners = found.data.relations.filter((relation) => relation.type === 'ownedBy');
    const group = owners.length === 1 ? /^group:default\/(.+)$/.exec(owners[0]!.targetRef)?.[1] : undefined;
    const ownerTeam = team.safeParse(group);
    return ownerTeam.success ? { service, ownerTeam: ownerTeam.data } : null;
  },
});
