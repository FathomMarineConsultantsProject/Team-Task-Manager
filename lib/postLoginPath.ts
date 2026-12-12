const KEY = "post-login-path";

/** Remember an AI connection approval page so sign-in can return to it. */
export function rememberPostLoginPath() {
  if (window.location.pathname.startsWith("/oauth/")) {
    sessionStorage.setItem(KEY, window.location.pathname + window.location.search);
  }
}

export function postLoginPath() {
  const path = sessionStorage.getItem(KEY);
  return path?.startsWith("/oauth/") ? path : "/dashboard";
}

export function clearPostLoginPath() {
  sessionStorage.removeItem(KEY);
}
