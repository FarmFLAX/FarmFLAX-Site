// Sends visitors on farmflax.com and farmflax-site.pages.dev to the main address, https://www.farmflax.com.
// Preview links (xxxx.farmflax-site.pages.dev) are left alone so test versions still open.
const MAIN = "www.farmflax.com";
const REDIRECT_HOSTS = new Set(["farmflax.com", "farmflax-site.pages.dev"]);

export async function onRequest({ request, next }) {
  const url = new URL(request.url);
  // Bank callbacks must reach the server on whatever address the bank was given.
  if (REDIRECT_HOSTS.has(url.hostname) && !url.pathname.startsWith("/api/")) {
    url.hostname = MAIN;
    url.protocol = "https:";
    return Response.redirect(url.toString(), 301);
  }
  return next();
}
