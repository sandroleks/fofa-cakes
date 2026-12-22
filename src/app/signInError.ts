const PARAMETERS = ['error', 'error_code', 'error_description', 'sb'];

const fragment = (url: URL) => new URLSearchParams(url.hash.slice(1));

/** True when Google or Supabase sent her back with an error. */
export function hasSignInError(): boolean {
  const url = new URL(window.location.href);
  return url.searchParams.has('error') || fragment(url).has('error');
}

/** Takes the error out of the address, so that a reload doesn't show it again. */
export function removeSignInError(): void {
  const url = new URL(window.location.href);
  if (fragment(url).has('error')) url.hash = '';
  for (const name of PARAMETERS) url.searchParams.delete(name);
  history.replaceState(history.state, '', url);
}
