/**
 * A per-user connector the signed-in person can use: one attached to a
 * workspace they can see. Says whether they have set their own key, never
 * what it is.
 */
export type MyConnection = {
  id: string;
  name: string;
  kind: string;
  hasValue: boolean;
  /** When their key was last set; null while they have none. */
  modifiedAt: Date | null;
};
