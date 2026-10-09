/** What server actions return: data on success, a message for the reader on failure. */
export type ActionResult<T extends object = object> =
  ({ ok: true } & T) | { ok: false; error: string };
