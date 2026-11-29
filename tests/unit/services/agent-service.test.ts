import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../src/api/index.js', () => ({
    deleteAgent: vi.fn(),
}));

vi.mock('../../../src/auth/token-manager.js', () => ({
    getValidAccessToken: vi.fn().mockResolvedValue('token-123'),
}));

import { deleteAgent } from '../../../src/api/index.js';
import { removeAgentById } from '../../../src/services/agent-service.js';

describe('agent-service', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('removeAgentById', () => {
        it('calls deleteAgent with the agent id and the bearer auth', async () => {
            vi.mocked(deleteAgent).mockResolvedValue({ data: undefined } as never);

            await expect(removeAgentById('abc')).resolves.toEqual({ ok: true });

            const options = vi.mocked(deleteAgent).mock.calls[0]![0] as {
                path: { agentId: string };
                auth: (scheme: unknown) => Promise<string | undefined>;
            };
            expect(options.path).toEqual({ agentId: 'abc' });
            await expect(options.auth({ type: 'http', scheme: 'bearer' })).resolves.toBe('token-123');
        });

        it('returns the server message and status instead of throwing', async () => {
            vi.mocked(deleteAgent).mockResolvedValue({
                error: { message: 'not found' },
                response: { status: 404 },
            } as never);

            await expect(removeAgentById('abc')).resolves.toEqual({ ok: false, message: 'not found', status: 404 });
        });

        it('falls back to a default message', async () => {
            vi.mocked(deleteAgent).mockResolvedValue({ error: {} } as never);
            await expect(removeAgentById('abc')).resolves.toEqual({
                ok: false,
                message: 'Failed to remove agent',
                status: undefined,
            });
        });

        it('rejects on network failure', async () => {
            vi.mocked(deleteAgent).mockRejectedValue(new TypeError('Failed to fetch'));
            await expect(removeAgentById('abc')).rejects.toThrow('Failed to fetch');
        });
    });
});
