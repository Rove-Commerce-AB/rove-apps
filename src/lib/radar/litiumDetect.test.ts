import { describe, expect, it } from "vitest";
import {
  LITIUM_CLASSIFICATION_NAMES,
  inferLitiumLoginButtonVariant,
  looksLikeGraphqlEndpoint,
  looksLikeLitiumLoginPage,
} from "@/lib/radar/litiumDetectSignals";

describe("looksLikeGraphqlEndpoint", () => {
  it("accepts JSON GraphQL errors", () => {
    expect(
      looksLikeGraphqlEndpoint(
        400,
        JSON.stringify({
          errors: [{ message: "Must provide query string" }],
        }),
        "application/json"
      )
    ).toBe(true);
  });

  it("accepts 405", () => {
    expect(looksLikeGraphqlEndpoint(405, "", "text/plain")).toBe(true);
  });

  it("rejects HTML marketing 404", () => {
    expect(
      looksLikeGraphqlEndpoint(
        404,
        "<!doctype html><html><body>Page not found</body></html>",
        "text/html"
      )
    ).toBe(false);
  });
});

describe("looksLikeLitiumLoginPage", () => {
  it("detects login form with Litium branding", () => {
    const html = `<html><body><img alt="Litium"/><form><input name="username"/><input type="password"/><button>Login</button></form></body></html>`;
    expect(looksLikeLitiumLoginPage(html)).toBe(true);
  });

  it("rejects Litium-less password page", () => {
    expect(
      looksLikeLitiumLoginPage(
        `<html><body><input type="password"/><button>Login</button></body></html>`
      )
    ).toBe(false);
  });
});

describe("inferLitiumLoginButtonVariant", () => {
  it("detects blue MVC-ish button", () => {
    const html = `<button style="background:#0d6efd">Login</button>`;
    expect(inferLitiumLoginButtonVariant(html)).toBe("mvc_blue");
  });

  it("returns null when ambiguous", () => {
    expect(inferLitiumLoginButtonVariant("<button>Login</button>")).toBe(null);
  });
});

describe("LITIUM_CLASSIFICATION_NAMES", () => {
  it("covers react accelerator label", () => {
    expect(LITIUM_CLASSIFICATION_NAMES.litium_8_react).toContain("React");
  });
});
