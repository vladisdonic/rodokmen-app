import { beforeAll, describe, expect, it } from "vitest";

describe("presignPut", () => {
  beforeAll(() => {
    // Podpis je lokálny výpočet – stačia vymyslené údaje, nič sa neodosiela.
    process.env.AWS_REGION = "eu-central-1";
    process.env.AWS_ENDPOINT_URL_S3 = "https://storage.example.invalid";
    process.env.AWS_ACCESS_KEY_ID = "test";
    process.env.AWS_SECRET_ACCESS_KEY = "test";
  });

  it("nepridá do URL checksum prázdneho tela a podpíše typ aj dĺžku", async () => {
    const { presignPut } = await import("./storage");
    const url = new URL(await presignPut("uploads/videos/a.mp4", "video/mp4", 1234));
    const params = [...url.searchParams.keys()].map((key) => key.toLowerCase());
    expect(params.some((key) => key.startsWith("x-amz-checksum") || key === "x-amz-sdk-checksum-algorithm")).toBe(false);
    expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe("content-length;content-type;host");
  });
});
