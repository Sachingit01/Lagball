// Loaded into the site's own processes during e2e: requests to other hosts fail, so the saved releases are used.
const real = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const { hostname } = new URL(input instanceof Request ? input.url : input);
  if (hostname === "localhost" || hostname === "127.0.0.1") return real(input, init);
  return Promise.reject(new Error(`Blocked during e2e: ${hostname}`));
};
