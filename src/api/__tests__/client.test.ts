import { describe, expect, it } from "vitest";
import { ApiError, errMsg, formatProblemDetail, sessionEvents, unwrap } from "../client.js";

describe("OpenAPI typed client & Problem Details", () => {
  it("formats RFC 9457 Problem Details with validation errors", () => {
    const msg = formatProblemDetail(
      {
        title: "Unprocessable Entity",
        status: 422,
        detail: "validation failed",
        errors: [
          { location: "body.email", message: "expected format email" },
          { location: "body.password", message: "expected length >= 8" },
        ],
      },
      422,
    );
    expect(msg).toBe("validation failed (body.email: expected format email; body.password: expected length >= 8)");
  });

  it("extracts readable message via errMsg", () => {
    expect(errMsg(new ApiError(400, "invalid verification token"))).toBe("invalid verification token");
    expect(errMsg(new Error("network failure"))).toBe("network failure");
  });

  it("throws ApiError on non-OK unwrap responses", async () => {
    const res = new Response(JSON.stringify({ detail: "not found" }), { status: 404 });
    await expect(
      unwrap(Promise.resolve({ error: { title: "Not Found", detail: "tunnel not found" }, response: res })),
    ).rejects.toMatchObject({
      status: 404,
      message: "tunnel not found",
    });
  });

  it("dispatches zone-specific expired events", () => {
    let seenZone: string | undefined;
    const handler = (ev: Event) => {
      seenZone = (ev as CustomEvent<{ zone: string }>).detail.zone;
    };
    sessionEvents.addEventListener("expired", handler);
    sessionEvents.dispatchEvent(new CustomEvent("expired", { detail: { zone: "zone2" } }));
    sessionEvents.removeEventListener("expired", handler);
    expect(seenZone).toBe("zone2");
  });
});
