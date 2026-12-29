import { createStart, createCsrfMiddleware, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { SITE_ORIGIN } from "./lib/canonical";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";

const canonicalPages = createMiddleware().server(async ({ request, next }) => {
  const url = new URL(request.url);
  if (
    (request.method === "GET" || request.method === "HEAD") &&
    (url.hostname === "www.bookease.live" ||
      (url.hostname === "bookease.live" && url.protocol === "http:")) &&
    /^\/(?:pricing|terms|refunds|privacy|contact|a\/[^/]+)?\/?$/.test(url.pathname)
  ) {
    return Response.redirect(SITE_ORIGIN + url.pathname + url.search, 301);
  }
  return next();
});

const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// Start installs this automatically when src/start.ts is absent; defining the
// file opts out, so re-add it explicitly to keep server functions protected
// from cross-site requests.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

export const startInstance = createStart(() => ({
  functionMiddleware: [attachSupabaseAuth],
  requestMiddleware: [errorMiddleware, csrfMiddleware, canonicalPages],
}));
