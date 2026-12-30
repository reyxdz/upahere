import { expect, test } from "vitest";
import { colors } from "./colors";

test("every brand color is a full six-digit hex code", () => {
  for (const value of Object.values(colors)) {
    expect(value).toMatch(/^#[0-9A-F]{6}$/);
  }
});

test("no two brand colors are the same", () => {
  const values = Object.values(colors);
  expect(new Set(values).size).toBe(values.length);
});
