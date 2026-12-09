import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  SignInCancelledError,
  SignInRefusedError,
  authorizeInPopup,
  openSignInPopup,
  relayOAuthCallback,
} from '@/platform/oauth/signInPopup';

function listen() {
  const received: unknown[] = [];
  const channel = new BroadcastChannel('smartspace.oauth');
  channel.onmessage = (event: MessageEvent) => received.push(event.data);
  return { received, close: () => channel.close() };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('relayOAuthCallback', () => {
  // Red when the relay passes on less than the provider gave it, or does not
  // close the popup.
  it('passes the provider answer to the window that started, and closes', async () => {
    const close = vi.spyOn(window, 'close').mockImplementation(() => undefined);
    window.history.replaceState(
      null,
      '',
      '/oauth/callback?state=state-1&code=code-1'
    );
    const channel = listen();

    relayOAuthCallback();
    await settle();

    expect(channel.received).toEqual([
      { state: 'state-1', code: 'code-1', error: undefined },
    ]);
    expect(close).toHaveBeenCalled();
    channel.close();
  });

  // Red when a page opened with no state posts anything.
  it('does nothing when opened without a state', async () => {
    const close = vi.spyOn(window, 'close').mockImplementation(() => undefined);
    window.history.replaceState(null, '', '/oauth/callback?code=code-1');
    const channel = listen();

    relayOAuthCallback();
    await settle();

    expect(channel.received).toEqual([]);
    expect(close).not.toHaveBeenCalled();
    channel.close();
  });
});

function popupWindow() {
  return { location: { href: 'about:blank' }, close: vi.fn() };
}

function providerAnswers(message: object) {
  const channel = new BroadcastChannel('smartspace.oauth');
  channel.postMessage(message);
  channel.close();
}

const authorizeUrl = 'https://login.test/authorize?state=s-1';

describe('openSignInPopup', () => {
  // Red when the provider's pages keep a handle on this tab.
  it('cuts the popup off from this tab', () => {
    const popup = { opener: window } as unknown as Window;
    vi.spyOn(window, 'open').mockReturnValue(popup);

    expect(openSignInPopup()).toBe(popup);
    expect(popup.opener).toBeNull();
  });
});

describe('authorizeInPopup', () => {
  // Red when a sign-in cancelled while it was being started still sends the
  // popup to the provider and waits.
  it('stops at once when cancelled before the provider was reached', async () => {
    const popup = popupWindow();
    const controller = new AbortController();
    controller.abort();

    await expect(
      authorizeInPopup(
        popup as unknown as Window,
        authorizeUrl,
        controller.signal
      )
    ).rejects.toBeInstanceOf(SignInCancelledError);
    expect(popup.location.href).toBe('about:blank');
    expect(popup.close).toHaveBeenCalled();
  });

  // Red when a cancel while waiting leaves the popup open.
  it('stops and closes the popup when cancelled while waiting', async () => {
    const popup = popupWindow();
    const controller = new AbortController();
    const signIn = authorizeInPopup(
      popup as unknown as Window,
      authorizeUrl,
      controller.signal
    );

    controller.abort();

    await expect(signIn).rejects.toBeInstanceOf(SignInCancelledError);
    expect(popup.close).toHaveBeenCalled();
  });

  // Red when a refusal at the provider resolves, reads as a cancel, or loses
  // the provider's error code.
  it.each([
    ['access_denied', 'The sign-in was declined.'],
    [
      'invalid_scope',
      'The provider could not sign you in (invalid_scope). Ask your admin to check this connection.',
    ],
  ])('fails with the provider refusal %s', async (error, said) => {
    const popup = popupWindow();
    const signIn = authorizeInPopup(popup as unknown as Window, authorizeUrl);

    providerAnswers({ state: 's-1', error });

    await expect(signIn).rejects.toBeInstanceOf(SignInRefusedError);
    await expect(signIn).rejects.toThrow(said);
  });

  // Red when an answer with neither a code nor an error resolves, or reads as
  // a refusal.
  it('fails when the provider answers with neither a code nor an error', async () => {
    const popup = popupWindow();
    const signIn = authorizeInPopup(popup as unknown as Window, authorizeUrl);

    providerAnswers({ state: 's-1' });

    await expect(signIn).rejects.toThrow('not completed');
    await expect(signIn).rejects.not.toBeInstanceOf(SignInRefusedError);
  });

  // Red when a provider address with no state waits for an answer that can
  // never be matched.
  it('fails at once when the provider address has no state', async () => {
    const popup = popupWindow();

    await expect(
      authorizeInPopup(
        popup as unknown as Window,
        'https://login.test/authorize'
      )
    ).rejects.toThrow('could not be started');
    expect(popup.location.href).toBe('about:blank');
  });
});
