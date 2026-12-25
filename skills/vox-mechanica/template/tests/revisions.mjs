/**
 * The protocol revisions that the check requires, and how the MCP client of
 * the SDK is told to use each. The check runs every example on each of them.
 *
 * - `{ pin }` is exactly that revision. The client does not fall back.
 * - `'legacy'` is the `initialize` handshake of the earlier revisions. The
 *   client of the pinned SDK proposes 2025-11-25 in it, and it refuses to pin
 *   a revision before 2026-07-28.
 *
 * The check does not rely on the mode alone. On every start it requires that
 * the client negotiated the revision and that the handshake of the server
 * names it.
 */
export const REVISIONS = [
  { revision: '2026-07-28', mode: { pin: '2026-07-28' } },
  { revision: '2025-11-25', mode: 'legacy' },
];
