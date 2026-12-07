/**
 * A per-user connector the signed-in person can use: one attached to a
 * workspace they can see. Says whether they have set their own key or signed
 * in, never what is stored.
 */
export type MyConnection = {
  id: string;
  name: string;
  kind: string;
  /** `oauth`: they sign in with the provider. `apiKey`: they paste a key. `other`: a kind this app cannot set up. */
  authType: 'apiKey' | 'oauth' | 'other';
  hasValue: boolean;
  /** When their key or sign-in was last set; null while they have none. */
  modifiedAt: Date | null;
};

/** What the provider hands back to finish a sign-in. */
export type ConnectionSignInResult = { state: string; code: string };
