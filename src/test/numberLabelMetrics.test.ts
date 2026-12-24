import { describe, expect, it } from "vitest";
import { getNumberLabelMetrics } from "@/editor/numberLabelMetrics";

describe("getNumberLabelMetrics", () => {
  it("keeps the base radius for a single digit and grows for longer labels", () => {
    const singleDigit = getNumberLabelMetrics(9, 16);
    const doubleDigit = getNumberLabelMetrics(10, 16);
    const tripleDigit = getNumberLabelMetrics(100, 16);

    expect(singleDigit).toMatchObject({ text: "9", baseRadius: 16, effectiveRadius: 16, diameter: 32, fontSize: 19.2 });
    expect(doubleDigit.effectiveRadius).toBeGreaterThan(singleDigit.effectiveRadius);
    expect(tripleDigit.effectiveRadius).toBeGreaterThan(doubleDigit.effectiveRadius);
  });

  it("shrinks again when the number uses fewer characters", () => {
    const tripleDigit = getNumberLabelMetrics(100, 16);
    const doubleDigit = getNumberLabelMetrics(10, 16);
    const singleDigit = getNumberLabelMetrics(9, 16);

    expect(tripleDigit.effectiveRadius).toBeGreaterThan(doubleDigit.effectiveRadius);
    expect(doubleDigit.effectiveRadius).toBeGreaterThan(singleDigit.effectiveRadius);
  });

  it("falls back for invalid numbers and radii", () => {
    expect(getNumberLabelMetrics(Number.NaN, Number.NaN)).toMatchObject({
      text: "1",
      baseRadius: 16,
      effectiveRadius: 16,
      diameter: 32,
      fontSize: 19.2,
    });
    expect(getNumberLabelMetrics(7, -4).baseRadius).toBe(16);
  });

  it("clamps persisted radii to the inspector range", () => {
    expect(getNumberLabelMetrics(7, 4).baseRadius).toBe(8);
    expect(getNumberLabelMetrics(7, 100).baseRadius).toBe(80);
  });
});
