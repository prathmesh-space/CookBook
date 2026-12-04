import { lookup as dnsLookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { Agent, fetch as undiciFetch } from "undici";

export const DEFAULT_IMPORT_TIMEOUT_MS = 10_000;
export const DEFAULT_IMPORT_MAX_BYTES = 2_621_440; // 2.5 MiB
export const DEFAULT_IMPORT_MAX_REDIRECTS = 5;

const REDIRECT_STATUS_CODES = new Set([301, 302, 303, 307, 308]);
const BLOCKED_STATUS_CODES = new Set([401, 403, 429]);

export type SsrfFetchFailureReason =
  | "invalid_url"
  | "ssrf_blocked"
  | "fetch_blocked"
  | "unsupported_content_type"
  | "too_large"
  | "too_many_redirects"
  | "timeout"
  | "fetch_failed";

export type SsrfFetchResult =
  | {
      ok: true;
      html: string;
      finalUrl: string;
      contentType: string;
    }
  | {
      ok: false;
      reason: SsrfFetchFailureReason;
      message: string;
      status?: number;
    };

export interface LookupAddress {
  address: string;
  family: number;
}

export type LookupFn = (hostname: string) => Promise<LookupAddress[]>;

export interface SsrfFetcherOptions {
  lookup?: LookupFn;
  fetchImpl?: (url: string, init: RequestInit & { dispatcher?: unknown }) => Promise<Response>;
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
}

function buildSsrfBlockList(): BlockList {
  const list = new BlockList();
  // IPv4 special-purpose, private, loopback, link-local, CGNAT, multicast, reserved
  list.addSubnet("0.0.0.0", 8, "ipv4");
  list.addSubnet("10.0.0.0", 8, "ipv4");
  list.addSubnet("100.64.0.0", 10, "ipv4");
  list.addSubnet("127.0.0.0", 8, "ipv4");
  list.addSubnet("169.254.0.0", 16, "ipv4");
  list.addSubnet("172.16.0.0", 12, "ipv4");
  list.addSubnet("192.0.0.0", 24, "ipv4");
  list.addSubnet("192.0.2.0", 24, "ipv4");
  list.addSubnet("192.168.0.0", 16, "ipv4");
  list.addSubnet("198.18.0.0", 15, "ipv4");
  list.addSubnet("198.51.100.0", 24, "ipv4");
  list.addSubnet("203.0.113.0", 24, "ipv4");
  list.addSubnet("224.0.0.0", 4, "ipv4");
  list.addSubnet("240.0.0.0", 4, "ipv4");

  // IPv6 unspecified, loopback, NAT64, ULA, link-local, multicast
  // (IPv4-mapped ::ffff:a.b.c.d addresses are automatically checked against IPv4 rules by Node's BlockList)
  list.addAddress("::", "ipv6");
  list.addAddress("::1", "ipv6");
  list.addSubnet("64:ff9b::", 96, "ipv6");
  list.addSubnet("100::", 64, "ipv6");
  list.addSubnet("2001::", 32, "ipv6");
  list.addSubnet("2001:db8::", 32, "ipv6");
  list.addSubnet("fc00::", 7, "ipv6");
  list.addSubnet("fe80::", 10, "ipv6");
  list.addSubnet("ff00::", 8, "ipv6");

  return list;
}

const SSRF_BLOCKLIST = buildSsrfBlockList();

function stripIpv6Brackets(hostname: string): string {
  if (hostname.startsWith("[") && hostname.endsWith("]")) {
    return hostname.slice(1, -1);
  }
  return hostname;
}

export function isBlockedIpAddress(address: string): boolean {
  const clean = stripIpv6Brackets(address.trim());
  const family = isIP(clean);
  if (family === 4) {
    return SSRF_BLOCKLIST.check(clean, "ipv4");
  }
  if (family === 6) {
    return SSRF_BLOCKLIST.check(clean, "ipv6");
  }
  return true;
}

function validateUrlSyntax(
  rawUrl: string,
): { ok: true; url: URL } | { ok: false; reason: "invalid_url" | "ssrf_blocked"; message: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, reason: "invalid_url", message: "Please enter a recipe URL." };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: "invalid_url", message: "Enter a valid http(s) recipe URL." };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      ok: false,
      reason: "invalid_url",
      message: "Only http:// and https:// recipe URLs are supported.",
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      reason: "invalid_url",
      message: "Recipe URLs cannot include embedded credentials.",
    };
  }

  if (parsed.port !== "" && parsed.port !== "80" && parsed.port !== "443") {
    return {
      ok: false,
      reason: "invalid_url",
      message: "Recipe URLs must use standard HTTP/HTTPS ports.",
    };
  }

  const host = stripIpv6Brackets(parsed.hostname);
  if (!host) {
    return { ok: false, reason: "invalid_url", message: "Recipe URL must include a hostname." };
  }

  if (isIP(host) !== 0 && isBlockedIpAddress(host)) {
    return {
      ok: false,
      reason: "ssrf_blocked",
      message: "That URL resolves to a restricted network address.",
    };
  }

  return { ok: true, url: parsed };
}

function isSupportedHtmlContentType(headerValue: string | null): { ok: boolean; mime: string } {
  const raw = (headerValue ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  return {
    ok: raw === "text/html" || raw === "application/xhtml+xml",
    mime: raw || "unknown",
  };
}

function looksLikeWafChallenge(html: string): boolean {
  const sample = html.slice(0, 12_000).toLowerCase();
  return (
    sample.includes("cf-browser-verification") ||
    sample.includes("_cf_chl_opt") ||
    sample.includes("challenge-platform") ||
    (sample.includes("just a moment...") && sample.includes("cloudflare")) ||
    sample.includes("captcha-delivery.com") ||
    sample.includes("px-captcha")
  );
}

async function readResponseWithByteCap(
  response: Response,
  maxBytes: number,
): Promise<{ ok: true; text: string } | { ok: false; reason: "too_large" | "fetch_failed"; message: string }> {
  if (!response.body) {
    const text = await response.text();
    if (Buffer.byteLength(text, "utf8") > maxBytes) {
      return {
        ok: false,
        reason: "too_large",
        message: "The recipe page exceeded the maximum allowed size.",
      };
    }
    return { ok: true, text };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => undefined);
          return {
            ok: false,
            reason: "too_large",
            message: "The recipe page exceeded the maximum allowed size.",
          };
        }
        chunks.push(value);
      }
    }
  } catch {
    return {
      ok: false,
      reason: "fetch_failed",
      message: "Unable to read the recipe page response.",
    };
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return {
    ok: true,
    text: new TextDecoder("utf-8", { fatal: false }).decode(combined),
  };
}

const defaultLookup: LookupFn = async (hostname) => {
  const clean = stripIpv6Brackets(hostname);
  const results = await dnsLookup(clean, { all: true, verbatim: true });
  return results.map((entry) => ({
    address: entry.address,
    family: entry.family,
  }));
};

/**
 * Creates an SSRF-safe HTML fetcher that pins DNS lookups to validated public
 * IP addresses, disables auto-redirects, and enforces timeout/size/MIME limits.
 */
export function createSsrfSafeHtmlFetcher(
  options: SsrfFetcherOptions = {},
): (rawUrl: string) => Promise<SsrfFetchResult> {
  const lookupFn = options.lookup ?? defaultLookup;
  const fetchImpl =
    options.fetchImpl ??
    ((url: string, init: RequestInit & { dispatcher?: unknown }) =>
      undiciFetch(url, init as Parameters<typeof undiciFetch>[1]) as unknown as Promise<Response>);
  const timeoutMs = options.timeoutMs ?? DEFAULT_IMPORT_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? DEFAULT_IMPORT_MAX_BYTES;
  const maxRedirects = options.maxRedirects ?? DEFAULT_IMPORT_MAX_REDIRECTS;

  return async (rawUrl: string): Promise<SsrfFetchResult> => {
    let currentUrl = rawUrl;

    for (let hop = 0; hop <= maxRedirects; hop += 1) {
      const validated = validateUrlSyntax(currentUrl);
      if (!validated.ok) {
        return validated;
      }

      const targetUrl = validated.url;
      const hostname = stripIpv6Brackets(targetUrl.hostname);

      let resolvedAddresses: LookupAddress[];
      if (isIP(hostname) !== 0) {
        resolvedAddresses = [{ address: hostname, family: isIP(hostname) }];
      } else {
        try {
          resolvedAddresses = await lookupFn(hostname);
        } catch {
          return {
            ok: false,
            reason: "fetch_failed",
            message: "Unable to resolve the recipe site hostname.",
          };
        }
      }

      if (resolvedAddresses.length === 0) {
        return {
          ok: false,
          reason: "fetch_failed",
          message: "No network address found for that recipe URL.",
        };
      }

      for (const entry of resolvedAddresses) {
        if (isBlockedIpAddress(entry.address)) {
          return {
            ok: false,
            reason: "ssrf_blocked",
            message: "That URL resolves to a restricted network address.",
          };
        }
      }

      const pinned = resolvedAddresses[0];
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      const agent = options.fetchImpl
        ? undefined
        : new Agent({
            connect: {
              lookup: (_host, _opts, callback) => {
                callback(null, [{ address: pinned.address, family: pinned.family }]);
              },
            },
          });

      let response: Response;
      try {
        response = await fetchImpl(targetUrl.toString(), {
          method: "GET",
          redirect: "manual",
          signal: controller.signal,
          headers: {
            "User-Agent": "CookBookRecipeClipper/1.0 (+https://cookbook.app)",
            Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
          },
          ...(agent ? { dispatcher: agent } : {}),
        });
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return {
            ok: false,
            reason: "timeout",
            message: "The recipe site took too long to respond.",
          };
        }
        return {
          ok: false,
          reason: "fetch_failed",
          message: "Unable to connect to the recipe site.",
        };
      } finally {
        clearTimeout(timer);
        if (agent) {
          void agent.close().catch(() => undefined);
        }
      }

      if (REDIRECT_STATUS_CODES.has(response.status)) {
        const location = response.headers.get("location");
        if (!location) {
          return {
            ok: false,
            reason: "fetch_failed",
            message: "The recipe site returned an invalid redirect.",
          };
        }
        if (hop >= maxRedirects) {
          return {
            ok: false,
            reason: "too_many_redirects",
            message: "The recipe URL redirected too many times.",
          };
        }
        try {
          currentUrl = new URL(location, targetUrl).toString();
          continue;
        } catch {
          return {
            ok: false,
            reason: "invalid_url",
            message: "The recipe site redirected to an invalid URL.",
          };
        }
      }

      if (BLOCKED_STATUS_CODES.has(response.status)) {
        return {
          ok: false,
          reason: "fetch_blocked",
          status: response.status,
          message:
            "This site blocked automated recipe fetching. Paste the recipe text below instead.",
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          reason: "fetch_failed",
          status: response.status,
          message: `The recipe site returned HTTP ${response.status}.`,
        };
      }

      const contentType = isSupportedHtmlContentType(
        response.headers.get("content-type"),
      );
      if (!contentType.ok) {
        return {
          ok: false,
          reason: "unsupported_content_type",
          message: "That URL did not return an HTML recipe page.",
        };
      }

      const bodyResult = await readResponseWithByteCap(response, maxBytes);
      if (!bodyResult.ok) {
        return bodyResult;
      }

      if (looksLikeWafChallenge(bodyResult.text)) {
        return {
          ok: false,
          reason: "fetch_blocked",
          status: response.status,
          message:
            "This site uses bot protection. Paste the recipe text below instead.",
        };
      }

      return {
        ok: true,
        html: bodyResult.text,
        finalUrl: targetUrl.toString(),
        contentType: contentType.mime,
      };
    }

    return {
      ok: false,
      reason: "too_many_redirects",
      message: "The recipe URL redirected too many times.",
    };
  };
}
