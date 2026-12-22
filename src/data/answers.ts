// Some answers don't say whether the request was done: the server is busy or
// broken, or the sign-in had run out. They must count as "no connection".

/** Statuses after which the same request is worth sending again. */
const unsure = (status: number) => status === 401 || status === 408 || status === 429 || status >= 500;

export function answering(send: typeof fetch = (input, init) => fetch(input, init)): typeof fetch {
  return async (input, init) => {
    const response = await send(input, init);
    const address = input instanceof Request ? input.url : String(input);
    // supabase-js takes a 429 here to mean the session is dead, and signs her out.
    if (address.includes('/auth/v1/token') && response.status === 429) {
      return new Response(response.body, { status: 503, headers: response.headers });
    }
    // An error with a code means "refused" to the app, so these lose theirs.
    if (address.includes('/rest/v1/') && unsure(response.status)) {
      return new Response(JSON.stringify({ code: '', message: `No clear answer (HTTP ${response.status}).` }), {
        status: response.status, headers: { 'content-type': 'application/json' },
      });
    }
    return response;
  };
}
