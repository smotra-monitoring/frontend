/**
 * Integration test: navigating to `/agent` renders the AgentsPage with the AgentStatesWidget
 */

import { describe, it, expect, beforeAll, vi } from 'vitest';

vi.mock('../../src/auth/auth-guard.js', () => ({
  protectRoute: vi.fn().mockResolvedValue(true),
  canAccessPublicRoute: vi.fn().mockReturnValue({ allowed: true }),
}));

vi.mock('../../src/api/index.js', async (importOriginal) => {
  const { mockAgents } = await import('../mocks/agent-data.js');
  const actual = await importOriginal<typeof import('../../src/api/index.js')>();
  return {
    ...actual,
    listAgents: vi.fn().mockResolvedValue({
      data: {
        agents: mockAgents,
        pagination: { page: 1, page_size: 100, total_items: mockAgents.length, total_pages: 1, has_next: false },
      },
    }),
    getAgent: vi.fn().mockImplementation(async (options: { path: { agentId: string } }) => ({
      data: mockAgents.find(a => a.id === options.path.agentId),
      response: { status: 200 },
    })),
    deleteAdgent: vi.fn().mockResolvedValue({ response: { status: 204 } }),
  };
});

import { initializeRouter, navigate } from '../../src/pages/router.js';
import { protectRoute } from '../../src/auth/auth-guard.js';
import { deleteAgent } from '../../src/api/index.js';
import { mockAgents } from '../mocks/agent-data.js';

describe('Agents page routing (Integration)', () => {
  let appRoot: HTMLElement;

  beforeAll(async () => {
    // jsdom does not implement scrollIntoView (used by router's smoothScrollTo)
    Element.prototype.scrollIntoView = vi.fn();
    window.history.replaceState({}, '', '/agent');
    appRoot = document.createElement('div');
    appRoot.id = 'app';
    document.body.appendChild(appRoot);
    await initializeRouter(appRoot);
  });

  it('renders AgentStatesWidget when loading /agent directly', async () => {
    await vi.waitFor(() => {
      expect(appRoot.querySelectorAll('.agent-states-row')).toHaveLength(mockAgents.length);
    });

    expect(appRoot.querySelector('.agents-page')).toBeTruthy();
    expect(appRoot.querySelector('.agent-states-widget__title h2')?.textContent).toBe('Agent States');
  });

  it('highlights the Agents sidebar link as active', () => {
    const active = appRoot.querySelector('.sidebar__link--active');
    expect(active?.getAttribute('data-route')).toBe('/agent');
  });

  it('opens the details side panel from the whole row and closes it with Escape', async () => {
    await vi.waitFor(() => {
      expect(appRoot.querySelectorAll('.agent-states-row')).toHaveLength(mockAgents.length);
    });

    const row = appRoot.querySelector<HTMLTableRowElement>('.agent-states-row')!;
    const button = row.querySelector<HTMLButtonElement>('.chevron-btn')!;
    const panel = appRoot.querySelector<HTMLElement>('#side-panel')!;

    expect(panel.classList.contains('side-panel--open')).toBe(false);

    row.querySelector<HTMLElement>('.agent-states-row__name')!.click();

    expect(panel.classList.contains('side-panel--open')).toBe(true);
    await vi.waitFor(() => expect(panel.querySelector('#side-panel-title')?.textContent).toBe(mockAgents[0]!.name));
    expect(row.classList.contains('agent-states-row--selected')).toBe(true);
    expect(button.getAttribute('aria-expanded')).toBe('true');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(panel.classList.contains('side-panel--open')).toBe(false);
    expect(row.classList.contains('agent-states-row--selected')).toBe(false);
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(button);
  });

  it('navigates from /dashboard to /agent via the router', async () => {
    await navigate('/dashboard');
    expect(appRoot.querySelector('.agents-page')).toBeNull();
    expect(window.location.pathname).toBe('/dashboard');

    await navigate('/agent');
    expect(protectRoute).toHaveBeenCalledWith('/agent');
    expect(window.location.pathname).toBe('/agent');
    expect(appRoot.querySelector('.agents-page .agent-states-widget')).toBeTruthy();
  });

  it('removes an agent with two clicks, closes its panel and shows a toast', async () => {
    await vi.waitFor(() => {
      expect(appRoot.querySelectorAll('.agent-states-row')).toHaveLength(mockAgents.length);
    });

    const row = appRoot.querySelector<HTMLTableRowElement>('.agent-states-row')!;
    const agentId = row.dataset.agentId!;
    const panel = appRoot.querySelector<HTMLElement>('#side-panel')!;
    row.querySelector<HTMLElement>('.agent-states-row__name')!.click();
    expect(panel.classList.contains('side-panel--open')).toBe(true);

    const remove = row.querySelector<HTMLButtonElement>('[data-action="remove-agent"]')!;
    remove.click();
    expect(remove.dataset.confirming).toBe('true');
    expect(deleteAgent).not.toHaveBeenCalled();

    remove.click();

    expect(deleteAgent).toHaveBeenCalledWith(expect.objectContaining({ path: { agentId } }));
    await vi.waitFor(() => {
      expect(appRoot.querySelector(`.agent-states-row[data-agent-id="${agentId}"]`)).toBeNull();
    });
    expect(appRoot.querySelectorAll('.agent-states-row')).toHaveLength(mockAgents.length - 1);
    expect(panel.classList.contains('side-panel--open')).toBe(false);
    expect(appRoot.querySelector('.toast--success')).toBeTruthy();
  });
});
