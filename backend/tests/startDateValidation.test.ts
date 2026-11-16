import { describe, expect, it } from "vitest";
import { getStartDateError } from "../src/utils/startDateValidation.js";

describe("GMT trip start-date validation", () => {
  const now = new Date("2026-11-16T16:45:00.000Z");

  it("allows today's GMT date", () => {
    expect(getStartDateError("2026-11-16", now)).toBeUndefined();
  });

  it("allows a future GMT date", () => {
    expect(getStartDateError("2026-11-17", now)).toBeUndefined();
  });

  it("rejects a past GMT date", () => {
    expect(getStartDateError("2026-11-15", now)).toContain("Past trip start dates");
  });

  it("rejects malformed or impossible calendar dates", () => {
    expect(getStartDateError("2026-02-30", now)).toContain("valid YYYY-MM-DD");
    expect(getStartDateError("not-a-date", now)).toContain("valid YYYY-MM-DD");
  });
});
