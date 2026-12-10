// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { GET } from "@/app/.well-known/assetlinks.json/route";

describe("GET /.well-known/assetlinks.json", () => {
  const prevPackageName = process.env.ANDROID_APP_PACKAGE_NAME;
  const prevFingerprints = process.env.ANDROID_APP_SHA256_FINGERPRINTS;

  afterEach(() => {
    if (prevPackageName !== undefined) {
      process.env.ANDROID_APP_PACKAGE_NAME = prevPackageName;
    } else {
      delete process.env.ANDROID_APP_PACKAGE_NAME;
    }
    if (prevFingerprints !== undefined) {
      process.env.ANDROID_APP_SHA256_FINGERPRINTS = prevFingerprints;
    } else {
      delete process.env.ANDROID_APP_SHA256_FINGERPRINTS;
    }
  });

  it("serves Digital Asset Links JSON with configurable package name and SHA-256 fingerprints", async () => {
    process.env.ANDROID_APP_PACKAGE_NAME = "com.example.cookbook";
    process.env.ANDROID_APP_SHA256_FINGERPRINTS =
      "AA:BB:CC:DD, EE:FF:00:11 , ";

    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");

    const body = (await response.json()) as Array<{
      relation: string[];
      target: {
        namespace: string;
        package_name: string;
        sha256_cert_fingerprints: string[];
      };
    }>;

    expect(body).toEqual([
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: {
          namespace: "android_app",
          package_name: "com.example.cookbook",
          sha256_cert_fingerprints: ["AA:BB:CC:DD", "EE:FF:00:11"],
        },
      },
    ]);
  });

  it("serves a clean default statement when Android env vars are unset", async () => {
    delete process.env.ANDROID_APP_PACKAGE_NAME;
    delete process.env.ANDROID_APP_SHA256_FINGERPRINTS;

    const response = await GET();
    expect(response.status).toBe(200);
    const body = (await response.json()) as Array<{
      relation: string[];
      target: {
        namespace: string;
        package_name: string;
        sha256_cert_fingerprints: string[];
      };
    }>;

    expect(body).toEqual([
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: {
          namespace: "android_app",
          package_name: "com.cookbook.app",
          sha256_cert_fingerprints: [],
        },
      },
    ]);
  });
});
