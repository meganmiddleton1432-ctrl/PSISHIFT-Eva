// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ConlangStudioPage from '@/pages/conlang-studio';

// These tests lock in the friendly empty-state that Studio panels render when
// somebody deep-links to a disabled tab (Task #22). They render the real
// <ConlangStudioPage />, navigate to `?tab=translator` and `?tab=grammar`,
// assert the rendered `disabled-tab-message-*` element + copy, click the CTA,
// and verify the active tab and URL flip to Setup. A future panel refactor
// that drops the message back to an empty UI will fail these assertions.

// ────────────────────────────────────────────────────────────────────────────
// Browser-API stubs that jsdom doesn't ship out of the box but the Studio
// page touches transitively (TTS, scrollIntoView, matchMedia).
// ────────────────────────────────────────────────────────────────────────────
beforeEach(() => {
  // jsdom has no SpeechSynthesis; the TTS module guards on its presence so
  // leaving it undefined is fine. Only stub what the page actively calls.
  if (!('scrollIntoView' in HTMLElement.prototype)) {
    HTMLElement.prototype.scrollIntoView = vi.fn();
  }
  if (!('matchMedia' in window)) {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }),
    });
  }
  // Block any stray fetches — the cached query data below means the page
  // shouldn't hit the network during these tests, but if any sub-component
  // tries to we want a clear failure rather than a hang.
  vi.stubGlobal('fetch', vi.fn(() =>
    Promise.reject(new Error('fetch should not be called in disabled-tab tests')),
  ));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  // Reset URL so each test starts from a clean slate.
  window.history.replaceState(null, '', '/conlang-studio');
  window.localStorage.clear();
});

// ────────────────────────────────────────────────────────────────────────────
// Studio fixtures
// ────────────────────────────────────────────────────────────────────────────
function makeStudio(overrides: Record<string, unknown> = {}): any {
  return {
    id: 'studio-test',
    languageName: '',
    languageDescription: '',
    inspirations: [],
    scriptStyle: 'auto',
    wordOrder: 'SVO',
    toneLanguage: false,
    ttsLang: 'en-US',
    symbols: [],
    grammar: [],
    dictionary: [],
    particles: [],
    syntaxGuide: null,
    status: 'idle',
    ...overrides,
  };
}

function renderStudio(studio: any, initialUrl = '/conlang-studio') {
  window.history.replaceState(null, '', initialUrl);
  const qc = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        staleTime: Infinity,
        refetchOnWindowFocus: false,
        // No queryFn — every query in the page reads from `setQueryData`
        // below, so we never need to actually fetch.
        queryFn: async () => studio,
      },
      mutations: { retry: false },
    },
  });
  qc.setQueryData(['/api/studio/conlang'], studio);
  return render(
    <QueryClientProvider client={qc}>
      <ConlangStudioPage />
    </QueryClientProvider>,
  );
}

// ────────────────────────────────────────────────────────────────────────────
// Tests
// ────────────────────────────────────────────────────────────────────────────
describe('Studio disabled-tab message — deep-link rendering', () => {
  it('renders the "Set up your language first" empty-state when deep-linking to ?tab=translator with no language', async () => {
    renderStudio(makeStudio(), '/conlang-studio?tab=translator');

    const message = await screen.findByTestId('disabled-tab-message-translator');
    expect(message).toBeTruthy();
    expect(message.textContent).toContain('Set up your language first');

    // Title and description are individually addressable for the UI to style
    // — this also asserts the description copy survived the refactor.
    expect(screen.getByTestId('disabled-tab-title-translator').textContent)
      .toBe('Set up your language first');
    expect(
      screen.getByTestId('disabled-tab-description-translator').textContent,
    ).toMatch(/setup wizard/i);

    // The CTA button is wired with the contracted test-id and label.
    const cta = screen.getByTestId('button-disabled-tab-cta-translator');
    expect(cta.textContent).toBe('Go to Setup');
  });

  it('renders the same empty-state on ?tab=grammar', async () => {
    renderStudio(makeStudio(), '/conlang-studio?tab=grammar');

    const message = await screen.findByTestId('disabled-tab-message-grammar');
    expect(message).toBeTruthy();
    expect(within(message).getByTestId('disabled-tab-title-grammar').textContent)
      .toBe('Set up your language first');
    expect(within(message).getByTestId('button-disabled-tab-cta-grammar').textContent)
      .toBe('Go to Setup');
  });

  it('renders the tailored "Generate your alphabet first" empty-state on ?tab=translator when the language is set up but has no alphabet', async () => {
    renderStudio(
      makeStudio({ languageName: 'Eldari', symbols: [], dictionary: [] }),
      '/conlang-studio?tab=translator',
    );

    const message = await screen.findByTestId('disabled-tab-message-translator');
    expect(within(message).getByTestId('disabled-tab-title-translator').textContent)
      .toBe('Generate your alphabet first');
    expect(within(message).getByTestId('button-disabled-tab-cta-translator').textContent)
      .toBe('Go to Characters');
  });
});

describe('Studio disabled-tab message — CTA navigates to Setup', () => {
  it('clicking "Go to Setup" from the translator empty-state lands the user on Setup and updates the URL', async () => {
    const user = userEvent.setup();
    renderStudio(makeStudio(), '/conlang-studio?tab=translator');

    // Sanity: we start on the translator empty-state.
    await screen.findByTestId('disabled-tab-message-translator');

    const cta = screen.getByTestId('button-disabled-tab-cta-translator');
    await user.click(cta);

    // The URL flips to ?tab=setup so the active tab is shareable.
    await waitFor(() => {
      const params = new URLSearchParams(window.location.search);
      expect(params.get('tab')).toBe('setup');
    });

    // The Setup panel is the visible tab; the translator panel is hidden.
    const setupPanel = screen.getByTestId('panel-setup');
    expect(setupPanel.className).not.toContain('hidden');
    const translatorPanel = screen.getByTestId('panel-translator');
    expect(translatorPanel.className).toContain('hidden');

    // The translator's empty-state element still exists in the DOM (it lives
    // inside panel-translator which is now display:none), but it's no longer
    // visible to the user — assert that via its closest panel container.
    const stillRenderedMessage = screen.getByTestId('disabled-tab-message-translator');
    expect(stillRenderedMessage.closest('[data-testid="panel-translator"]'))
      .toBe(translatorPanel);
  });

  it('clicking "Go to Setup" from the grammar empty-state also lands on Setup', async () => {
    const user = userEvent.setup();
    renderStudio(makeStudio(), '/conlang-studio?tab=grammar');

    await screen.findByTestId('disabled-tab-message-grammar');
    await user.click(screen.getByTestId('button-disabled-tab-cta-grammar'));

    await waitFor(() => {
      expect(new URLSearchParams(window.location.search).get('tab')).toBe('setup');
    });
    expect(screen.getByTestId('panel-setup').className).not.toContain('hidden');
    expect(screen.getByTestId('panel-grammar').className).toContain('hidden');
  });
});
