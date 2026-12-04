// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createSsrfSafeHtmlFetcher } from "@/lib/recipes/ssrf-fetch";

function makePublicLookup(ip = "93.184.216.34", family: 4 | 6 = 4) {
  return async () => [{ address: ip, family }];
}

describe("SSRF-safe HTML fetcher", () => {
  it("rejects non-http(s) schemes, embedded credentials, non-standard ports, and private IP literals", async () => {
    const fetcher = createSsrfSafeHtmlFetcher({
      lookup: makePublicLookup(),
      fetchImpl: async () => new Response("<html></html>", { status: 200, headers: { "content-type": "text/html" } }),
    });

    await expect(fetcher("file:///etc/passwd")).resolves.toMatchObject({
      ok: false,
      reason: "invalid_url",
    });
    await expect(fetcher("https://user:pass@example.com/recipe")).resolves.toMatchObject({
      ok: false,
      reason: "invalid_url",
    });
    await expect(fetcher("https://example.com:8080/recipe")).resolves.toMatchObject({
      ok: false,
      reason: "invalid_url",
    });
    await expect(fetcher("http://127.0.0.1/admin")).resolves.toMatchObject({
      ok: false,
      reason: "ssrf_blocked",
    });
    await expect(fetcher("http://169.254.169.254/latest/meta-data/")).resolves.toMatchObject({
      ok: false,
      reason: "ssrf_blocked",
    });
    await expect(fetcher("http://[::1]/")).resolves.toMatchObject({
      ok: false,
      reason: "ssrf_blocked",
    });
  });

  it("blocks DNS responses containing any private, loopback, or metadata IP (DNS rebinding guard)", async () => {
    const fetcher = createSsrfSafeHtmlFetcher({
      lookup: async () => [
        { address: "93.184.216.34", family: 4 },
        { address: "10.0.0.1", family: 4 },
      ],
      fetchImpl: async () => {
        throw new Error("fetchImpl should not be called when DNS resolves to private IP");
      },
    });

    const result = await fetcher("https://rebind.example.com/recipe");
    expect(result).toMatchObject({
      ok: false,
      reason: "ssrf_blocked",
    });
  });

  it("validates manual redirects and blocks redirects to private/metadata hosts", async () => {
    let callCount = 0;
    const fetcher = createSsrfSafeHtmlFetcher({
      lookup: async (hostname) => {
        if (hostname === "169.254.169.254" || hostname === "internal.local") {
          return [{ address: "192.168.1.50", family: 4 }];
        }
        return [{ address: "93.184.216.34", family: 4 }];
      },
      fetchImpl: async (url, init) => {
        expect(init?.redirect).toBe("manual");
        callCount += 1;
        if (callCount === 1) {
          return new Response(null, {
            status: 302,
            headers: { location: "https://internal.local/secret" },
          });
        }
        throw new Error("Should not follow redirect to internal host");
      },
    });

    const result = await fetcher("https://foodblog.example.com/pasta");
    expect(result).toMatchObject({
      ok: false,
      reason: "ssrf_blocked",
    });
  });

  it("follows safe manual redirects up to maxRedirects and returns text/html", async () => {
    let hop = 0;
    const fetcher = createSsrfSafeHtmlFetcher({
      lookup: makePublicLookup(),
      fetchImpl: async () => {
        hop += 1;
        if (hop === 1) {
          return new Response(null, {
            status: 301,
            headers: { location: "/recipes/lemon-pasta" },
          });
        }
        return new Response("<html><body><h1>Lemon Pasta</h1></body></html>", {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" },
        });
      },
    });

    const result = await fetcher("https://foodblog.example.com/old-pasta");
    expect(result).toMatchObject({
      ok: true,
      finalUrl: "https://foodblog.example.com/recipes/lemon-pasta",
    });
    if (result.ok) {
      expect(result.html).toContain("Lemon Pasta");
    }
  });

  it("maps 403/429 and WAF challenge pages to fetch_blocked", async () => {
    const forbiddenFetcher = createSsrfSafeHtmlFetcher({
      lookup: makePublicLookup(),
      fetchImpl: async () => new Response("Forbidden", { status: 403 }),
    });
    await expect(forbiddenFetcher("https://blocked.example.com/recipe")).resolves.toMatchObject({
      ok: false,
      reason: "fetch_blocked",
      status: 403,
    });

    const wafFetcher = createSsrfSafeHtmlFetcher({
      lookup: makePublicLookup(),
      fetchImpl: async () =>
        new Response("<html><title>Just a moment...</title><div id='cf-browser-verification'></div></html>", {
          status: 200,
          headers: { "content-type": "text/html" },
        }),
    });
    await expect(wafFetcher("https://waf.example.com/recipe")).resolves.toMatchObject({
      ok: false,
      reason: "fetch_blocked",
    });
  });

  it("enforces text/html content-type and maxBytes cap", async () => {
    const jsonFetcher = createSsrfSafeHtmlFetcher({
      lookup: makePublicLookup(),
      fetchImpl: async () =>
        new Response('{"ok":true}', {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    });
    await expect(jsonFetcher("https://api.example.com/data")).resolves.toMatchObject({
      ok: false,
      reason: "unsupported_content_type",
    });

    const oversizedFetcher = createSsrfSafeHtmlFetcher({
      lookup: makePublicLookup(),
      maxBytes: 100,
      fetchImpl: async () =>
        new Response(`<html>${"a".repeat(500)}</html>`, {
          status: 200,
          headers: { "content-type": "text/html" },
        }),
    });
    await expect(oversizedFetcher("https://huge.example.com/recipe")).resolves.toMatchObject({
      ok: false,
      reason: "too_large",
    });
  });
});
