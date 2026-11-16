import { afterEach, describe, expect, it, vi } from "vitest";
import { retryTransientRequest } from "../src/utils/retryTransientRequest.js";

afterEach(() => {
  vi.useRealTimers();
});

describe("retryTransientRequest", () => {
  it("retries fetch failures with a nested transient network cause", async () => {
    vi.useFakeTimers();
    const request = vi.fn().mockRejectedValue(
      new TypeError("fetch failed", {
        cause: Object.assign(new Error("read EHOSTUNREACH"), { code: "EHOSTUNREACH" })
      })
    );

    const result = retryTransientRequest(request);
    const rejection = expect(result).rejects.toThrow("fetch failed");
    await vi.advanceTimersByTimeAsync(3000);

    await rejection;
    expect(request).toHaveBeenCalledTimes(3);
  });

  it("does not retry non-transient errors", async () => {
    const request = vi.fn().mockRejectedValue(new Error("invalid API key"));

    await expect(retryTransientRequest(request)).rejects.toThrow("invalid API key");
    expect(request).toHaveBeenCalledTimes(1);
  });
});
