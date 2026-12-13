import { NextResponse } from "next/server";
import { getAndroidAssetLinksConfig } from "@/lib/env";

export async function GET() {
  const { packageName, sha256CertFingerprints } = getAndroidAssetLinksConfig();

  return NextResponse.json(
    [
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: {
          namespace: "android_app",
          package_name: packageName,
          sha256_cert_fingerprints: sha256CertFingerprints,
        },
      },
    ],
    {
      status: 200,
      headers: {
        "Cache-Control": "public, max-age=3600",
      },
    },
  );
}
