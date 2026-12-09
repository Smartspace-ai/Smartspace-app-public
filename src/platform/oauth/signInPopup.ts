/**
 * The browser side of signing in to a connected tool: a popup goes to the
 * provider, the provider sends it back to this app's callback page, and that
 * page hands the result to the window that started the sign-in.
 *
 * The hand-over is a BroadcastChannel, not `window.opener`: a provider page
 * that isolates its window cuts the opener link for good, and a channel only
 * needs both pages to be this app. Any page of this app can post on it, so
 * the starter takes only a message carrying the `state` it started with.
 */

import { removeSplash } from '@/platform/boot/removeSplash';

export const OAUTH_CALLBACK_PATH = '/oauth/callback';
export const OAUTH_CHANNEL = 'smartspace.oauth';

/** As long as the API keeps a started sign-in. */
const SIGN_IN_TIMEOUT_MS = 10 * 60 * 1000;

/** What the callback page posts: the provider's answer, as it gave it. */
export type OAuthCallbackMessage = {
  state: string;
  code?: string;
  error?: string;
};

/**
 * This app's origin, sent when a sign-in starts. The provider sends the person to the install's
 * one sign-in address, which passes them on to OAUTH_CALLBACK_PATH on this origin.
 */
export const oauthAppOrigin = () => window.location.origin;

/** A sign-in the person cancelled, or left by closing the dialog: not a failure. */
export class SignInCancelledError extends Error {
  constructor() {
    super('The sign-in was cancelled.');
    this.name = 'SignInCancelledError';
  }
}

/** The provider answered with an error, its OAuth code in `error`, instead of signing the person in. */
export class SignInRefusedError extends Error {
  constructor(readonly error: string) {
    super(
      error === 'access_denied'
        ? 'The sign-in was declined.'
        : `The provider could not sign you in (${error}). Ask your admin to check this connection.`
    );
    this.name = 'SignInRefusedError';
  }
}

/**
 * Opens the popup. Call it straight from the click, before any request:
 * a browser blocks a popup opened after an await. Null when it was blocked.
 */
export const openSignInPopup = (): Window | null => {
  const popup = window.open(
    'about:blank',
    '_blank',
    'popup,width=520,height=680'
  );
  // The provider's pages get no handle on this tab; the answer comes back
  // over the channel, not through the opener.
  if (popup) popup.opener = null;
  return popup;
};

/**
 * Sends the popup to the provider and resolves with the code it hands back.
 * Rejects when the provider answers with an error, the wait is aborted, or
 * nothing comes back in time. The popup is closed either way.
 */
export function authorizeInPopup(
  popup: Window,
  authorizeUrl: string,
  signal?: AbortSignal
): Promise<{ state: string; code: string }> {
  const state = new URL(authorizeUrl).searchParams.get('state');

  return new Promise((resolve, reject) => {
    // Cancelled while the sign-in was being started: an abort listener added
    // now would never fire.
    if (signal?.aborted) {
      popup.close();
      reject(new SignInCancelledError());
      return;
    }
    // No answer could ever be matched to this sign-in.
    if (!state) {
      popup.close();
      reject(new Error('The sign-in could not be started.'));
      return;
    }
    const channel = new BroadcastChannel(OAUTH_CHANNEL);
    const finish = (settle: () => void) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      channel.close();
      popup.close();
      settle();
    };
    const onAbort = () => finish(() => reject(new SignInCancelledError()));
    const timer = setTimeout(
      () => finish(() => reject(new Error('The sign-in took too long.'))),
      SIGN_IN_TIMEOUT_MS
    );

    channel.onmessage = (event: MessageEvent<OAuthCallbackMessage>) => {
      const message = event.data;
      // Someone else's sign-in, or a link the person was handed.
      if (message?.state !== state) return;
      const { code, error } = message;
      if (code) finish(() => resolve({ state, code }));
      else if (error) finish(() => reject(new SignInRefusedError(error)));
      else finish(() => reject(new Error('The sign-in was not completed.')));
    };
    signal?.addEventListener('abort', onAbort);

    popup.location.href = authorizeUrl;
  });
}

/**
 * Run instead of the app when a provider sends the popup back to
 * OAUTH_CALLBACK_PATH: posts what the provider gave to the window that started
 * the sign-in, and closes. main.tsx calls it before the app or its own
 * Microsoft sign-in starts, so neither can hold the page or read its `state`.
 */
export function relayOAuthCallback() {
  const params = new URLSearchParams(window.location.search);
  const state = params.get('state');
  if (state) {
    const message: OAuthCallbackMessage = {
      state,
      code: params.get('code') ?? undefined,
      error: params.get('error') ?? undefined,
    };
    const channel = new BroadcastChannel(OAUTH_CHANNEL);
    channel.postMessage(message);
    channel.close();
    window.close();
  }
  // Seen only when the window could not close itself, or was opened by hand.
  removeSplash();
  const root = document.getElementById('root');
  if (root)
    root.textContent = 'You can close this window and go back to the chat.';
}
