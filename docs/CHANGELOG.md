# Changelog

All notable changes to the Smotra Frontend project will be documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- **Remove agent**: Each row on `/agent` has a trash button next to the details chevron with a two-click confirmation (first click turns it red, it reverts after 4 seconds or on blur); the second click calls `DELETE /agents/{agentId}`; see `docs/features/agents-page.md`
  - Removes the agent from the list, closes the details panel if it showed that agent, and reports success or failure with a toast
  - New `src/services/agent-service.ts` (`removeAgentById` returns a `RemoveAgentResult` instead of throwing on HTTP errors)
- **Agent details side panel**: Clicking an agent row on `/agent` opens a non-modal overlay panel on the right with foldable **General**, **Network** and **Config patch preview** sections; see `docs/features/agent-details-panel.md`
  - The Desired config version in each row is now a button that opens the panel with the stored configuration patch (`GET /agent/{agentId}/configuration`) fetched and shown
  - The config is fetched on open and on swap only, never refetched automatically
  - Closes with the close button, `Escape` or a click outside the panel; section state is in memory only (defaults on page load, kept across close/reopen); the selected row is highlighted (`aria-current`)
  - New generic `SidePanel` component, `AgentDetailsPanel` widget, `agent-details-panel-state` and `agent-details-render` utilities
- **Agent config preview**: Data layer behind the config patch preview (`GET /agent/{agentId}/configuration`)
  - `src/state/agent-config-state.ts`: fetch-on-demand state for the selected agent, never refetched automatically; responses of superseded requests are discarded; failures keep the server's own error message
  - `src/utils/agent-config-render.ts`: pure, escaped HTML renderer; see `docs/features/agent-config-preview.md`

### Changed
- **Agent details moved to the side panel**: The inline expandable detail row and the "Toggle All" button of the Agent States Widget are removed; all information from the row (general, IP addresses) is now in the side panel sections. The chevron button opens the panel instead of expanding the row (`aria-controls="side-panel"`, label "Show details for ...")
- **OpenAPI `AgentStatus.dropped_result_count`**: Regenerated client (`src/api/types.gen.ts`, `schemas.gen.ts`) now includes the required `dropped_result_count` field (results discarded because the server permanently rejected them, HTTP 400/422)
  - `AgentStatus` is only part of the agent-submitted `AgentHeartbeat`; the frontend does not read or render it, so no UI, state or mock changes were needed (build type-checks cleanly)

### Fixed
- **Container failed to start under a hardened Kubernetes `securityContext`**: With `capabilities.drop: [ALL]`, Nginx exited with `chown("/var/cache/nginx/client_temp", 101) failed (1: Operation not permitted)`.
**Root cause:** the `nginx:alpine` image starts the master process as root and needs `CAP_CHOWN`/`CAP_SETUID`/`CAP_SETGID` to prepare cache directories and drop to the `nginx` user
  - The runtime image is now `nginxinc/nginx-unprivileged:alpine`: runs as UID 101, listens on **8080** (was 80), keeps temp files and the pid file in `/tmp`
  - Works with `runAsNonRoot: true`; with `readOnlyRootFilesystem: true` mount an `emptyDir` at `/tmp`
  - Deployments must change `containerPort` (and the Service `targetPort`) from 80 to 8080
- **Browser sent the user session token in `X-Agent-API-Key`**: `GET /agent/{agentId}/configuration` lists both the agent API key and the bearer scheme, and the generated client fills every listed scheme from the single `auth` callback.
**Root cause:** the callback ignored which scheme it was asked for and returned the token for all of them
  - Added `bearerAuth` (`src/auth/bearer-auth.ts`), which returns the token only for the `http` bearer scheme; all API call sites use it so the token is sent only as `Authorization: Bearer`
- **Agent details panel showed "Offline" for an agent that is online**: The panel rendered the agent from the agent list and derived the status when it opened, while the table row had been rendered earlier and still showed "Online".
**Root cause:** the list entry can be arbitrarily old (e.g. refresh Off), so its `last_seen_at` was judged against the current time
  - The panel now fetches the agent (`GET /agents/{agentId}`) on open and on swap, independently of the list, and shows "Loading..." until it arrives; server errors are shown with a Retry button
  - Removed the config "stale version" banner and `isConfigStale()`: the panel no longer reads the list
  - Table rows have the same staleness when refresh is Off; not addressed here
- **Build failure after OpenAPI `Agent.configVersion` split**: `npm run build` failed because the server-facing `Agent` schema now has `configVersionDesired` (required) and `configVersionCurrent` (nullable) instead of `configVersion`. 
**Root cause:** the regenerated client no longer exposes `configVersion`, which `AgentCard`, `AgentStatesWidget` and `sortAgents()` still read
  - Both versions are shown ("Desired Config Version" / "Current Config Version", "Not reported" when null); `SortField` `configVersion` replaced by `configVersionDesired` and `configVersionCurrent`
  - The agent-facing `AgentStatus.config_version` and `AgentConfig` schemas are unchanged, so the agent is not affected
  - Mocks, tests and `docs/features/agent-states-widget.md` updated

### Changed
- **Section replaced by Workspace**: Following the OpenAPI spec update, `sectionId` is now `workspaceId`; agents and users are children of a workspace, so the workspace is derived from them (the claim request no longer carries a section)
  - `Agent.workspaceId` (generated client), `FilterOptions.workspaceId`, `filterAgents()` filter and search, command palette search, and the "Workspace ID" field in agent details (`AgentCard`, `AgentStatesWidget`)
  - Test mocks, unit/integration tests and `docs/features/agent-states-widget.md` updated

### Fixed
- **Attribute-injection XSS in HTML escaping**: An agent name such as `x" autofocus onfocus="alert('XSS')` executed script on `/agent` (it was rendered inside `aria-label="..."`); the same applied to the claim modal and command palette `value="..."` attributes. 
**Root cause:** each component had its own `escapeHtml()` built on `div.textContent`/`innerHTML`, which does not escape `"` or `'`. All copies were replaced by a single `escapeHtml()` in `src/utils/dom-helpers.ts` that escapes `& < > " '`
  - Command palette highlighting now matches on raw text and escapes each segment, so a query like `39` or `amp` can no longer match inside an escaped entity
  - Unit tests for `escapeHtml()` and a regression test for the `aria-label` breakout in `AgentStatesWidget`
- **Stale session on 401**: When the server rejected the session token (e.g. all sessions purged server-side), API calls only logged errors and the user stayed on a broken page. 
**Root cause:** no global handling of `401 Unauthorized` responses. A response interceptor (`installUnauthorizedInterceptor()` in `src/services/auth-service.ts`) now clears the local session, stops token refresh and redirects to `/login`; login-flow endpoints (`/auth/oauth2/token`, `/auth/oauth2/revoke`, `/auth/logout`) are excluded
- **WebSocket reconnect**: Reconnect attempts now reuse the active configuration. 
**Root cause:** the reconnect timer called `connect()` with no arguments, which reset the custom `url`, `reconnectInterval` and `maxReconnectAttempts` to defaults
- **Agent detail expansion**: Clicking anywhere on an agent's summary row now expands or collapses its details; previously the click handler was attached only to the chevron button. Chevron icons and ARIA state stay synchronized, and keyboard button activation still toggles exactly once.

### Changed
- **Agent loading**: `loadAgents()` now fetches agents from the API server (`GET /agents`) with the session bearer token and all result pages, replacing the built-in fake agent data
  - Removed the unused fake data and the no-op `tags` filter branch from `src/state/agent-state.ts`
  - Unit tests for `loadAgents()`; `/agent` integration test now mocks the API; see `docs/features/agents-page.md`

### Added
- **Settings page (`/settings`)**: New private route with collapsible settings sections, starting with an **Active sessions** section
  - `SettingsPage` (`src/pages/settings.ts`) and `SessionsSection` (`src/widgets/sessions-section.ts`); one line per session showing every `Session` field (device, user agent, IP address, provider, created / last used / expires, ID), a "This device" badge, and a per-session **Terminate** button at the end of the line
  - **Terminate All** at the top of the section (`DELETE /sessions`, the current session is kept); both actions use an inline two-step confirmation
  - Folding is native `<details open>` styled with CSS; sections are open by default and the fold state is not stored in component state
  - `src/services/session-service.ts` (generated SDK wrapper) and `describeDevice()` in `src/utils/user-agent.ts`; `.settings-section` / `.session-row` styles in `components.css`
  - Unit and integration tests; documentation in `docs/features/settings-page.md`
- **Agent claim**: A **Claim** button on the Agents page opens a modal asking for `agent_id`, `claim_code` and an optional agent name, and claims the agent via `POST /agent/claim`
  - `ClaimAgentModal` (`src/components/claim-agent-modal.ts`), validators in `src/utils/claim-validation.ts`, `.claim-modal__*` styles in `components.css`
  - Inline validation, per-status error messages, clipboard paste buttons, focus trap, auto-close with success toast and automatic agent list reload
  - Unit and integration tests; documentation in `docs/features/agent-claim.md`
- **Agents Summary Widget**: The dashboard now shows a compact "online / total" agents tile instead of the full agent list; clicking it navigates to `/agent`
  - `AgentsSummaryWidget` (`src/widgets/agents-summary.ts`) hosted by `DashboardGrid`; grid columns narrowed to `minmax(220px, 1fr)` so several tiles fit per row
  - Unit and integration tests; documentation in `docs/features/agents-summary-widget.md`
- **Agents Page (`/agent`)**: New private route rendering the `AgentStatesWidget` as a dedicated full-width page
  - `AgentsPage` component (`src/pages/agents.ts`) with sidebar, refresh control, theme toggle, command palette and toasts
  - Route table exported as `ROUTES` from `src/pages/router.ts`
  - Sidebar "Agents" link now points to `/agent`
  - Unit and integration tests; documentation in `docs/features/agents-page.md`
- **Refresh Manager**: Centralized periodic data polling system for dashboard widgets
  - Built on global-state pattern for consistent pub/sub functionality
  - Configurable refresh frequencies (Off, 5s, 15s, 30s) via UI dropdown
  - Single timer management with automatic cleanup
  - Widget subscription API for automatic data refresh
  - Comprehensive unit and integration tests (40+ tests)
  - Full documentation in `docs/features/refresh-manager.md`
- **Refactored Refresh Manager to Refresh State**: Moved `src/services/refresh-manager.ts` to `src/state/refresh-state.ts` and `tests/unit/services/refresh-manager.test.ts` to `tests/unit/state/refresh-state.test.ts` to reflect that the module manages only its own state
- **Refresh Control Component**: UI component for selecting refresh frequency
  - Dropdown with frequency options in dashboard toolbar
  - Real-time integration with RefreshManager
  - Bulma CSS styling with WCAG 2.1 AA accessibility
  - Proper ARIA labels and keyboard navigation
- **TypeScript Configuration Documentation**: Comprehensive guide for multi-config setup
  - Detailed explanation of three TypeScript configurations (tsconfig.json, tsconfig.build.json, tsconfig.test.json)
  - Usage patterns and commands
  - Troubleshooting guide
  - Best practices and design rationale
- **Agent States Widget**: Self-contained table-based agent list component
  - Sortable columns (Name, Status, Last Seen) with visual indicators
  - CSS-only expandable rows showing full agent details (zero re-renders, 60fps animations)
  - "Toggle All" button to expand/collapse all rows at once
  - Status badges with pulse indicators for online/offline/unknown states
  - Full WCAG 2.1 AA accessibility with keyboard navigation and screen reader support
  - XSS protection with HTML escaping
  - Real-time updates via agent state subscription
  - Comprehensive unit tests (20 tests covering rendering, sorting, expand/collapse, accessibility)
- **Agent Online Threshold Configuration**: `AGENT_ONLINE_THRESHOLD_MS` constant in `config.ts` (5 minutes)
- **Agent Status Derivation**: `deriveAgentStatus()` utility computes status from `lastSeenAt` timestamp
- **Agent Utilities**: `formatLastSeen()` and `formatAbsoluteDate()` for timestamp formatting

### Changed
- **Testing Framework**: Migrated from Jest to Vitest v4.x
  - Faster test execution with native ESM support
  - Better TypeScript integration
  - V8 coverage provider instead of istanbul/nyc
  - Jest-compatible API for easy migration
- **TypeScript**: Upgraded to TypeScript 6.x
  - Latest language features and improvements
  - Enhanced type checking capabilities
  - Better ESM support
- **Node.js**: Upgraded to Node.js 24 LTS
  - Long-term support version
  - Improved performance
  - Modern JavaScript features
- **Dashboard Layout**: Replaced Bento-Box agent card grid with single AgentStatesWidget
  - More information-dense table layout instead of cards
  - Better scalability for 50+ agents
  - Faster scanning with vertical alignment
- **DashboardGrid Component**: Refactored from "agent-card factory" to "widget layout shell"
  - Simplified to mount single AgentStatesWidget (instead of creating AgentCard instances)
  - Preserves CSS Grid layout for future multi-widget scenarios
  - Full-width widget container spans all grid columns
- **Agent Type**: Re-exported `AgentListItem` from OpenAPI SDK as `Agent`
  - Single source of truth from generated types.gen.ts
  - All components use same type definition
  - Added `AgentStatus = 'online' | 'offline' | 'unknown'` derived type
- **Agent State Management**: Updated all methods for new Agent structure
  - `updateAgent()` now updates lastSeenAt, agentVersion, configVersion
  - `filterAgents()` uses deriveAgentStatus() and filters by sectionId, agentVersion, ipAddresses
  - `sortAgents()` sorts by name, derived status, lastSeenAt, agentVersion, configVersion
  - `getAgentCountByStatus()` uses deriveAgentStatus() to count agents
- **Agent Mock Data**: Completely rewritten to match AgentListItem shape
  - UUIDv7 IDs, sectionId, ipAddresses array, agentVersion, configVersion
  - All test mocks updated (agent-data.ts, websocket-messages.ts)
- **Command Palette**: Updated agent search to use new fields (sectionId, ipAddresses[0].ip, agentVersion)
- **Status Indicator**: Removed invalid status types (warning, error) from AgentStatus

### Updated
- Test configuration migrated from `jest.config.js` to `vitest.config.js`
- Updated all documentation to reflect Vitest usage
- Updated package dependencies to latest versions
- Documentation now references TypeScript 6.x
- **CSS Components**: Added 300+ lines of styling for AgentStatesWidget
  - `.agent-states-widget` container with border-radius: 12px
  - `.agent-states-table` full-width table with sortable headers
  - `.agent-states-row__details` with CSS-only expand/collapse transitions (max-height 0→800px, opacity 0→1)
  - `.agent-status-badge` colored pill badges for online/offline/unknown
  - `.agent-details__grid` two-column grid on tablet+
  - `@media (prefers-reduced-motion: reduce)` disables transitions
- **Integration Tests**: Updated all assertions for new Agent structure (dashboard.test.ts)
- **Unit Tests**: Updated agent-state.test.ts for new fields and null-safety
- **WebSocket Types**: Updated AgentUpdateMessage to include lastSeenAt, agentVersion, configVersion

### Fixed
- **Docker static asset packaging**: Removed symlink dependency from `public/` to prevent broken links in container images
  - Root cause: `public/dist -> ../dist` and `public/src -> ../src` symlinks were copied as links into the Nginx image, but the target paths were not present in the image
  - `tsconfig.build.json` now emits runtime assets directly to `public/dist`
  - Docker build now compiles frontend assets in a build stage and copies the resulting `public/` directory into the runtime Nginx image

### Planned
- Backend API integration for token refresh, user info, agent data
- Permission system and role-based access control
- Command palette extended actions
- Agent details page (click agent name to view full details)
- Filter controls (by status, section, version)
- Search/filter bar above agent table
- Export to CSV functionality
- Persist sort and filter preferences to localStorage

## [0.0.1] - 2026-05-10

### Added

#### Foundation & Architecture
- TypeScript project setup with ES modules (NodeNext)
- Component architecture with BaseComponent base class and lifecycle hooks
- Lightweight pub/sub state management system
- Client-side router with authentication guards
- OpenAPI client generation from backend specification
- Mobile-first responsive CSS architecture (8 stylesheet files)
- Jest testing infrastructure with jsdom environment

#### Authentication & Security
- OAuth2 with PKCE (Proof Key for Code Exchange) implementation
- Support for multiple OAuth providers: Okta, Auth0, Azure AD, Google, generic OIDC
- Token management with automatic expiration tracking
- Secure token storage in localStorage
- Authentication state management with pub/sub
- Login page with OAuth provider selection
- OAuth callback handler
- Auth guards for protected routes

#### UI Components
- **BaseComponent** - Abstract base class with lifecycle hooks (render, onMount, onUpdate, onDestroy)
- **AgentCard** - Bento-Box style card for agent display
- **DashboardGrid** - CSS Grid container with auto-fit (1-6+ columns)
- **ThemeToggle** - Three-state theme switcher button
- **StatusIndicator** - Pulsing status dot with ARIA labels
- **Sidebar** - Responsive navigation sidebar
- **ToastNotification** - Toast notification system
- **CommandPalette** - Cmd/Ctrl+K search modal

#### Pages
- Login page with OAuth provider selection
- OAuth callback handler page
- Dashboard page with Bento-Box grid layout
- Router with route definitions and auth guards

#### State Management
- **global-state** - Core pub/sub state manager
- **auth-state** - Authentication state with token tracking
- **agent-state** - Agent data management with filtering
- **theme-manager** - Theme detection, persistence, and application
- **viewport-state** - Responsive breakpoint tracking

#### Services
- **auth-service** - High-level authentication API
- **websocket-service** - WebSocket connection management

#### Utilities
- **storage** - Type-safe localStorage wrapper
- **theme-utils** - Theme detection and CSS class management
- **viewport-utils** - Breakpoint detection and column calculation
- **url-utils** - URL parameter parsing and manipulation
- **dom-helpers** - DOM manipulation utilities

#### Styling
- **base.css** - Root styles with smooth scroll
- **variables.css** - CSS custom properties for theming
- **theme-dark.css** - Dark mode color overrides (#0b0e14 background)
- **theme-light.css** - Light mode color overrides
- **layout.css** - Grid systems, flexbox, responsive structure
- **components.css** - Component-specific styles with mobile-first media queries
- **animations.css** - Keyframes with prefers-reduced-motion support
- **utilities.css** - Helper classes

#### Testing
- **175 tests** across 14 test suites (100% passing)
- **Unit tests**: Utils, state management, authentication
- **Integration tests**: OAuth flow, theme switching, responsive layouts, dashboard
- **Test mocks**: Agents, OAuth responses, WebSocket messages, viewport utilities
- **Browser API mocks**: localStorage, matchMedia, IntersectionObserver, ResizeObserver, crypto.subtle
- **Coverage**: ~85% code coverage

#### Documentation
- Main README.md with feature overview
- OAuth Authentication guide (docs/features/oauth-authentication.md)
- Theme Management guide (docs/features/theme-management.md)
- UI Design System guide (docs/features/ui-design-system.md)
- Testing Summary (docs/testing/TESTING_SUMMARY.md)
- Responsive Testing guide (docs/testing/responsive-testing.md)
- Roadmap (docs/ROADMAP.md)
- This Changelog

### Fixed
- 253 TypeScript compilation errors → 0 errors
- Added `.js` extensions to all relative imports (NodeNext requirement)
- Fixed type mismatches across components
- Added 10+ missing exports from state modules
- Resolved implicit `any` types throughout codebase
- Fixed async/await in router
- Implemented all missing utility functions (URL parsing, query strings)
- Fixed OAuth PKCE generation with crypto polyfills
- Implemented token refresh scheduling
- Fixed theme persistence and system detection
- Enhanced viewport tracking with ResizeObserver

### Changed
- Improved error handling across all modules
- Enhanced type safety (eliminated remaining `any` types)
- Consistent code style with ESLint and Prettier
- Optimized component render cycles
- Improved accessibility with ARIA labels

### Security
- PKCE implementation for OAuth2 (prevents authorization code interception)
- State parameter for CSRF protection in OAuth flow
- Token expiration tracking with automatic refresh
- Secure token storage in localStorage (HTTPS-only in production)

## [0.0.0] - 2026-04-01

### Added
- Initial project setup
- Repository structure
- Basic documentation structure

---

**Legend:**
- `Added` - New features
- `Changed` - Changes in existing functionality
- `Deprecated` - Soon-to-be removed features
- `Removed` - Removed features
- `Fixed` - Bug fixes
- `Security` - Security improvements
