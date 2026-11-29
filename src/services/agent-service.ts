/**
 * Agent service
 * Removes agents via the generated API client.
 */

import { deleteAgent } from '../api/index.js';
import { bearerAuth as auth } from '../auth/bearer-auth-guard.js';

/** HTTP errors are an expected outcome, so they are returned rather than thrown. */
export type RemoveAgentResult =
    | { ok: true }
    | { ok: false; message: string; status: number | undefined };

/**
 * Permanently remove an agent; its API key stops working immediately.
 * Only unexpected failures (e.g. network errors) reject.
 */
export async function removeAgentById(agentId: string): Promise<RemoveAgentResult> {
    const { error, response } = await deleteAgent({ path: { agentId }, auth });

    if (error) {
        return { ok: false, message: error.message ?? 'Failed to remove agent', status: response?.status };
    }
    return { ok: true };
}
