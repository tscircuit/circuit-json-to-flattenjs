import { BooleanOperations, ORIENTATION, Point } from "@flatten-js/core"
import { expect, test } from "bun:test"
import { convertCircuitJsonToFlattenJs } from "../index"

test("interpolated traces produce CCW outer islands and survive inline via drill subtraction", () => {
  const result = convertCircuitJsonToFlattenJs(
    [
      {
        type: "pcb_trace",
        pcb_trace_id: "trace_interp_via",
        route_thickness_mode: "interpolated",
        route: [
          { route_type: "wire", x: -4, y: -2, width: 0.5, layer: "top" },
          { route_type: "wire", x: 0, y: 0, width: 1.0, layer: "top" },
          {
            route_type: "via",
            x: 0,
            y: 0,
            from_layer: "top",
            to_layer: "bottom",
            outer_diameter: 1.4,
            hole_diameter: 0.6,
          },
          { route_type: "wire", x: 0, y: 0, width: 1.0, layer: "bottom" },
          { route_type: "wire", x: 4, y: 2, width: 0.5, layer: "bottom" },
        ],
      },
      {
        type: "pcb_smtpad",
        pcb_smtpad_id: "pad_overlap",
        shape: "circle",
        x: -2,
        y: -1,
        radius: 0.6,
        layer: "top",
      },
    ],
    { strict: true },
  )

  const topShapes = result.elements
    .filter((el) => el.role === "copper" && el.layer === "top")
    .flatMap((el) => el.shapes)
  const bottomShapes = result.elements
    .filter((el) => el.role === "copper" && el.layer === "bottom")
    .flatMap((el) => el.shapes)

  for (const shape of [...topShapes, ...bottomShapes]) {
    const outerFace = [...shape.faces][0]
    expect(outerFace?.orientation()).toBe(ORIENTATION.CCW)
  }

  expect(topShapes.some((s) => s.contains(new Point(-2, -1)))).toBe(true)
  expect(bottomShapes.some((s) => s.contains(new Point(2, 1)))).toBe(true)
  expect(topShapes.some((s) => s.contains(new Point(0, 0)))).toBe(false)
  expect(bottomShapes.some((s) => s.contains(new Point(0, 0)))).toBe(false)

  const interpWire = topShapes.find((s) => s.contains(new Point(-3, -1.5)))
  const circlePad = topShapes.find(
    (s) => s.contains(new Point(-2, -1)) && !s.contains(new Point(-3.5, -1.75)),
  )
  expect(interpWire).toBeDefined()
  expect(circlePad).toBeDefined()
  if (interpWire && circlePad) {
    const intersection = BooleanOperations.intersect(interpWire, circlePad)
    expect(intersection.area()).toBeGreaterThan(0.4)
  }
})
