/**
 * The protocol revisions that the check requires, and the options with which
 * the MCP client of the SDK uses each. The check runs every example on each.
 *
 * - `{ pin }` is exactly that revision. The client does not fall back, and it
 *   refuses to pin a revision before 2026-07-28.
 * - `'legacy'` is the `initialize` handshake of the earlier revisions. The
 *   client proposes the first revision that it supports, so each is named here.
 *   2025-06-18 is what Codex CLI 0.167.0 used.
 *
 * The check does not rely on the options alone. On every start it requires that
 * the client negotiated the revision.
 */
export const REVISIONS = [
  { revision: '2026-07-28', options: { versionNegotiation: { mode: { pin: '2026-07-28' } } } },
  { revision: '2025-11-25', options: { versionNegotiation: { mode: 'legacy' }, supportedProtocolVersions: ['2025-11-25'] } },
  { revision: '2025-06-18', options: { versionNegotiation: { mode: 'legacy' }, supportedProtocolVersions: ['2025-06-18'] } },
];
