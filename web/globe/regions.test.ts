import { expect, test } from "vitest";
import { regionOf } from "./regions";

test("names the country below", () => {
  expect(regionOf([-8, 31])).toBe("over Morocco");
  expect(regionOf([-100, 40])).toBe("over the United States");
  expect(regionOf([178, 67])).toBe("over Russia"); // on both sides of the date line
  expect(regionOf([-175, 67])).toBe("over Russia");
  expect(regionOf([28.2, -29.5])).toBe("over Lesotho"); // a hole in South Africa
  expect(regionOf([0, -89])).toBe("over Antarctica");
});
test("close to a coast, names the nearest country", () => {
  expect(regionOf([-12, 32])).toBe("off Morocco");
  expect(regionOf([0, 86])).toBe("off Greenland");
  expect(regionOf([179.9, 63])).toBe("off Russia");
  expect(regionOf([18, 34.5])).toBe("off Libya");
});
test("far out, names the ocean", () => {
  expect(regionOf([-125, -40])).toBe("over the South Pacific");
  expect(regionOf([-150, 40])).toBe("over the North Pacific");
  expect(regionOf([170, 38])).toBe("over the North Pacific");
  expect(regionOf([-40, 35])).toBe("over the North Atlantic");
  expect(regionOf([-15, -25])).toBe("over the South Atlantic");
  expect(regionOf([85, -25])).toBe("over the Indian Ocean");
  expect(regionOf([125, -45])).toBe("over the Indian Ocean");
  expect(regionOf([150, 88])).toBe("over the Arctic Ocean");
});
