/**
 * Pure Litium classification helpers (from detect-litium-version skill).
 * No I/O — safe for unit tests.
 */

export type LitiumClassification =
  | "litium_8_react"
  | "litium_8_mvc"
  | "litium_7"
  | "litium_8"
  | "litium"
  | null;

export const LITIUM_CLASSIFICATION_NAMES: Record<
  Exclude<LitiumClassification, null>,
  string
> = {
  litium_8_react: "Litium 8 React Accelerator",
  litium_8_mvc: "Litium 8 MVC",
  litium_7: "Litium 7",
  litium_8: "Litium 8",
  litium: "Litium",
};

/** True if body looks like a GraphQL endpoint rather than a site catch-all. */
export function looksLikeGraphqlEndpoint(
  status: number | null,
  body: string,
  contentType: string | null
): boolean {
  const lower = body.slice(0, 4000).toLowerCase();
  const ct = (contentType ?? "").toLowerCase();

  if (ct.includes("application/graphql") || ct.includes("application/json")) {
    if (
      /graphql|must provide|query|mutation|syntax error|introspection/i.test(
        lower
      )
    ) {
      return true;
    }
    if (status != null && status >= 400 && status < 500 && lower.includes("{")) {
      return true;
    }
  }

  if (
    /"errors"\s*:\s*\[/.test(body.slice(0, 2000)) &&
    /graphql|query|parse/i.test(lower)
  ) {
    return true;
  }

  if (status === 405 || status === 415) return true;

  if (
    /graphql|graphiql|apollo|storefront\.graphql/i.test(lower) &&
    !/<html[\s>]/i.test(lower.slice(0, 500))
  ) {
    return true;
  }

  if (/<!doctype html|<html[\s>]/i.test(lower.slice(0, 300))) {
    if (
      /page not found|sidan kunde inte|404|not found/i.test(lower) &&
      !/graphql/i.test(lower)
    ) {
      return false;
    }
  }

  return false;
}

/** Litium back-office / login page (not a generic 404). */
export function looksLikeLitiumLoginPage(html: string): boolean {
  const lower = html.toLowerCase();
  if (!/litium/i.test(lower)) return false;
  if (
    /page not found|sidan kunde inte hittas|404 not found/i.test(lower) &&
    !/(username|password|login|logga in)/i.test(lower)
  ) {
    return false;
  }
  const hasLoginUi =
    /type=["']password["']/i.test(html) ||
    /name=["'](?:username|password|login)["']/i.test(html) ||
    />(?:login|logga in)</i.test(html);
  return hasLoginUi;
}

/**
 * Best-effort button color from login HTML (skill uses vision; optional here).
 * null = ambiguous → prefer unclear over guessing.
 */
export function inferLitiumLoginButtonVariant(
  html: string
): "mvc_blue" | "v7_green" | null {
  const lower = html.toLowerCase();
  const buttonChunks = [
    ...html.matchAll(
      /<button[^>]*>[\s\S]{0,80}?(?:login|logga in)[\s\S]{0,40}?<\/button>/gi
    ),
    ...html.matchAll(/<(?:a|input)[^>]*(?:login|btn)[^>]*>/gi),
  ].map((m) => m[0]!.toLowerCase());

  const blob = (buttonChunks.join(" ") || lower).slice(0, 50000);

  const green =
    /#00[a-f0-9]{2}a[0-9a-f]|#0[d-f][a-f0-9]{2}9|#2ecc71|#1abc9c|#00b894|turquoise|teal|#0aa|#0a8|#0a9/i.test(
      blob
    ) ||
    /btn[^"']*green|background[^;]{0,40}(green|teal|turquoise)/i.test(blob);
  const blue =
    /#0d6efd|#007bff|#2563eb|#1d4ed8|#3b82f6|#0066cc|#0088cc/i.test(blob) ||
    /btn[^"']*blue|background[^;]{0,40}blue/i.test(blob);

  if (green && !blue) return "v7_green";
  if (blue && !green) return "mvc_blue";
  return null;
}
