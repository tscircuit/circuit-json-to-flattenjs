import { expect, test } from "bun:test"
import { ORIENTATION, Point, Polygon } from "@flatten-js/core"
import type { AnyCircuitElement } from "circuit-json"
import { convertCircuitJsonToFlattenJs as convert } from "../index"

const makeTrace = (route: unknown[]) =>
  [
    {
      type: "pcb_trace",
      pcb_trace_id: "t1",
      route,
    },
  ] as unknown as AnyCircuitElement[]

test("linear tapered wire produces exact trapezoid geometry with CCW outer winding", () => {
  const result = convert(
    makeTrace([
      {
        route_type: "wire",
        x: 0,
        y: 0,
        width: 0.4,
        start_width: 0.4,
        end_width: 1.2,
        width_interpolation_mode: "linear",
        layer: "top",
      },
      {
        route_type: "wire",
        x: 4,
        y: 0,
        width: 1.2,
        layer: "top",
      },
    ]),
    { roles: ["copper"], strict: true },
  )

  const shape = result.elements[0]!.shapes[0]!
  expect(shape).toBeInstanceOf(Polygon)
  expect(shape.isValid()).toBe(true)
  expect([...shape.faces][0]!.orientation()).toBe(ORIENTATION.CCW)
  expect(shape.area()).toBeCloseTo(3.2, 7)
  expect(shape.box.xmin).toBeCloseTo(0, 7)
  expect(shape.box.xmax).toBeCloseTo(4, 7)
  expect(shape.box.ymin).toBeCloseTo(-0.6, 7)
  expect(shape.box.ymax).toBeCloseTo(0.6, 7)
  expect(shape.contains(new Point(3.9, 0.5))).toBe(true)
  expect(shape.contains(new Point(0.1, 0.5))).toBe(false)
})

test("quadratic tapered wire matches exact area and profile in both widening and narrowing directions", () => {
  const widening = convert(
    makeTrace([
      {
        route_type: "wire",
        x: 0,
        y: 0,
        width: 0.2,
        start_width: 0.2,
        end_width: 1.4,
        width_interpolation_mode: "quadratic",
        layer: "top",
      },
      { route_type: "wire", x: 4, y: 0, width: 1.4, layer: "top" },
    ]),
    { roles: ["copper"], strict: true },
  ).elements[0]!.shapes[0]!

  expect(widening.isValid()).toBe(true)
  // Default curveTolerance (0.001 mm) bounds chord error, not length-scaled area.
  // For L = 4 mm, delta = 1.2 mm and N = 22 steps, area error is L*delta/(6*N^2) ~= 0.00165 mm^2.
  expect(widening.area()).toBeCloseTo(2.4, 2)
  // At t = 0.5, quadratic width is 0.2 + 1.2 * 0.25 = 0.5 (half-width 0.25).
  expect(widening.contains(new Point(2, 0.3))).toBe(false)
  expect(widening.contains(new Point(2, 0.2))).toBe(true)

  const tight = convert(
    makeTrace([
      {
        route_type: "wire",
        x: 0,
        y: 0,
        width: 0.2,
        start_width: 0.2,
        end_width: 1.4,
        width_interpolation_mode: "quadratic",
        layer: "top",
      },
      { route_type: "wire", x: 4, y: 0, width: 1.4, layer: "top" },
    ]),
    { roles: ["copper"], strict: true, curveTolerance: 1e-5 },
  ).elements[0]!.shapes[0]!
  expect(Math.abs(tight.area() - 2.4)).toBeLessThan(
    Math.abs(widening.area() - 2.4) / 50,
  )
  expect(tight.area()).toBeCloseTo(2.4, 4)

  const narrowing = convert(
    makeTrace([
      {
        route_type: "wire",
        x: 0,
        y: 0,
        width: 1.4,
        start_width: 1.4,
        end_width: 0.2,
        width_interpolation_mode: "quadratic",
        layer: "top",
      },
      { route_type: "wire", x: 4, y: 0, width: 0.2, layer: "top" },
    ]),
    { roles: ["copper"], strict: true },
  ).elements[0]!.shapes[0]!

  expect(narrowing.isValid()).toBe(true)
  expect(narrowing.area()).toBeCloseTo(2.4, 2)
  expect(narrowing.box.ymin).toBeCloseTo(-0.7, 7)
  expect(narrowing.box.ymax).toBeCloseTo(0.7, 7)
  expect(narrowing.contains(new Point(0.1, 0.55))).toBe(true)
  expect(narrowing.contains(new Point(3.9, 0.55))).toBe(false)
})

test("taper defaults to linear mode and falls back to wire width for omitted start_width", () => {
  const onlyEnd = convert(
    makeTrace([
      {
        route_type: "wire",
        x: 0,
        y: 0,
        width: 0.4,
        end_width: 1.2,
        layer: "top",
      },
      { route_type: "wire", x: 4, y: 0, width: 1.2, layer: "top" },
    ]),
    { roles: ["copper"], strict: true },
  ).elements[0]!.shapes[0]!

  expect(onlyEnd.area()).toBeCloseTo(3.2, 7)

  const explicitBoth = convert(
    makeTrace([
      {
        route_type: "wire",
        x: 0,
        y: 0,
        width: 0.4,
        start_width: 0.4,
        end_width: 1.2,
        layer: "top",
      },
      { route_type: "wire", x: 4, y: 0, width: 1.2, layer: "top" },
    ]),
    { roles: ["copper"], strict: true },
  ).elements[0]!.shapes[0]!

  expect(explicitBoth.area()).toBeCloseTo(3.2, 7)
})

test("via drill subtraction preserves a tapered wire polygon", () => {
  const result = convert(
    makeTrace([
      {
        route_type: "via",
        x: 0,
        y: 0,
        from_layer: "top",
        to_layer: "bottom",
        outer_diameter: 0.8,
        hole_diameter: 0.4,
      },
      {
        route_type: "wire",
        x: 0,
        y: 0,
        width: 0.8,
        start_width: 0.8,
        end_width: 0.2,
        width_interpolation_mode: "quadratic",
        layer: "top",
      },
      { route_type: "wire", x: 4, y: 0, width: 0.2, layer: "top" },
    ]),
    { roles: ["copper"], layer: "top", includeDrillHoles: true, strict: true },
  )

  const shapes = result.elements[0]!.shapes
  const tapered = shapes.find((s) => s.contains(new Point(2, 0)))
  expect(tapered).toBeDefined()
  expect(tapered!.isValid()).toBe(true)
  expect(tapered!.contains(new Point(0, 0))).toBe(false)
  expect(tapered!.contains(new Point(2, 0))).toBe(true)
  expect(tapered!.area()).toBeGreaterThan(1)
})

test("invalid taper widths or interpolation modes warn by default and throw in strict mode", () => {
  const badWidth = makeTrace([
    {
      route_type: "wire",
      x: 0,
      y: 0,
      width: 0.4,
      start_width: 0,
      end_width: 0.8,
      layer: "top",
    },
    { route_type: "wire", x: 4, y: 0, width: 0.8, layer: "top" },
  ])
  expect(convert(badWidth, { roles: ["copper"] }).warnings).toHaveLength(1)
  expect(() => convert(badWidth, { roles: ["copper"], strict: true })).toThrow()

  const badEndWidth = makeTrace([
    {
      route_type: "wire",
      x: 0,
      y: 0,
      width: 0.4,
      start_width: 0.4,
      end_width: -0.2,
      layer: "top",
    },
    { route_type: "wire", x: 4, y: 0, width: 0.4, layer: "top" },
  ])
  expect(convert(badEndWidth, { roles: ["copper"] }).warnings).toHaveLength(1)
  expect(() =>
    convert(badEndWidth, { roles: ["copper"], strict: true }),
  ).toThrow()

  const badMode = makeTrace([
    {
      route_type: "wire",
      x: 0,
      y: 0,
      width: 0.4,
      start_width: 0.4,
      end_width: 0.8,
      width_interpolation_mode: "cubic",
      layer: "top",
    },
    { route_type: "wire", x: 4, y: 0, width: 0.8, layer: "top" },
  ])
  expect(convert(badMode, { roles: ["copper"] }).warnings).toHaveLength(1)
  expect(() => convert(badMode, { roles: ["copper"], strict: true })).toThrow()
})
