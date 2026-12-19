import {
  BooleanOperations,
  Box,
  Circle,
  ORIENTATION,
  Point,
  Polygon,
} from "@flatten-js/core"
import { expect, test } from "bun:test"
import type { AnyCircuitElement } from "circuit-json"
import { convertCircuitJsonToFlattenJs } from "../index"
import mspm0g3507 from "./fixtures/boards/mspm0g3507.json"

test("clockwise BRep copper pour normalizes outer ring to CCW and holes to CW for FlattenJS boolean operations", () => {
  const result = convertCircuitJsonToFlattenJs(
    [
      {
        type: "pcb_copper_pour",
        pcb_copper_pour_id: "pour_cw_brep",
        layer: "top",
        covered_with_solder_mask: true,
        shape: "brep",
        brep_shape: {
          outer_ring: {
            vertices: [
              { x: 0, y: 0 },
              { x: 0, y: 10 },
              { x: 10, y: 10 },
              { x: 10, y: 0 },
            ],
          },
          inner_rings: [
            {
              vertices: [
                { x: 3, y: 3 },
                { x: 7, y: 3 },
                { x: 7, y: 7 },
                { x: 3, y: 7 },
              ],
            },
          ],
        },
      },
    ],
    { strict: true },
  )

  const pour = result.elements[0]!.shapes[0]!
  const faces = [...pour.faces]
  expect(faces[0]!.orientation()).toBe(ORIENTATION.CCW)
  expect(faces[1]!.orientation()).toBe(ORIENTATION.CW)

  const probe = new Polygon(new Box(0, 0, 2, 2))
  expect(BooleanOperations.intersect(pour, probe).area()).toBeCloseTo(4, 6)

  const drill = new Polygon(new Circle(new Point(1.5, 1.5), 0.5))
  expect(BooleanOperations.subtract(pour, drill).area()).toBeCloseTo(
    84 - Math.PI * 0.25,
    5,
  )
})

test("clockwise polygon pads, boards, cutouts, keepouts, and polygon plated holes emit CCW outer rings", () => {
  const cwSquare = [
    { x: 0, y: 0 },
    { x: 0, y: 4 },
    { x: 4, y: 4 },
    { x: 4, y: 0 },
  ]
  const elements = [
    {
      type: "pcb_smtpad",
      pcb_smtpad_id: "pad_cw",
      layer: "top",
      shape: "polygon",
      points: cwSquare,
    },
    {
      type: "pcb_board",
      pcb_board_id: "board_cw",
      center: { x: 2, y: 2 },
      thickness: 1.6,
      num_layers: 2,
      outline: cwSquare,
    },
    {
      type: "pcb_copper_pour",
      pcb_copper_pour_id: "pour_poly_cw",
      layer: "top",
      covered_with_solder_mask: true,
      shape: "polygon",
      points: cwSquare,
    },
    {
      type: "pcb_cutout",
      pcb_cutout_id: "cutout_cw",
      shape: "polygon",
      points: cwSquare,
    },
    {
      type: "pcb_keepout",
      pcb_keepout_id: "keepout_cw",
      shape: "outline",
      layers: ["top"],
      outline: cwSquare,
    },
    {
      type: "pcb_plated_hole",
      pcb_plated_hole_id: "ph_poly_cw",
      shape: "hole_with_polygon_pad",
      hole_shape: "circle",
      hole_diameter: 1,
      x: 0,
      y: 0,
      layers: ["top", "bottom"],
      pad_outline: [
        { x: -2, y: -2 },
        { x: -2, y: 2 },
        { x: 2, y: 2 },
        { x: 2, y: -2 },
      ],
    },
  ] as unknown as AnyCircuitElement[]

  const result = convertCircuitJsonToFlattenJs(elements, {
    layer: "top",
    strict: true,
  })
  for (const el of result.elements) {
    const faces = [...el.shapes[0]!.faces]
    expect(faces[0]!.orientation()).toBe(ORIENTATION.CCW)
    for (const holeFace of faces.slice(1)) {
      expect(holeFace.orientation()).toBe(ORIENTATION.CW)
    }
  }

  const pad = result.elements.find((e) => e.elementId === "pad_cw")!.shapes[0]!
  expect(
    BooleanOperations.unify(pad, new Polygon(new Box(2, 0, 6, 4))).area(),
  ).toBeCloseTo(24, 6)
  expect(
    BooleanOperations.subtract(pad, new Polygon(new Box(1, 1, 3, 3))).area(),
  ).toBeCloseTo(12, 6)
})

test("BRep copper pour with omitted inner_rings converts without crashing", () => {
  const result = convertCircuitJsonToFlattenJs(
    [
      {
        type: "pcb_copper_pour",
        pcb_copper_pour_id: "pour_no_holes",
        layer: "top",
        covered_with_solder_mask: true,
        shape: "brep",
        brep_shape: {
          outer_ring: {
            vertices: [
              { x: 0, y: 0 },
              { x: 0, y: 5 },
              { x: 5, y: 5 },
              { x: 5, y: 0 },
            ],
          },
        },
      } as unknown as AnyCircuitElement,
    ],
    { strict: true },
  )
  const poly = result.elements[0]!.shapes[0]!
  expect(poly.area()).toBeCloseTo(25, 6)
  expect([...poly.faces][0]!.orientation()).toBe(ORIENTATION.CCW)
})

test("all copper pours and board outline on mspm0g3507 have CCW outer rings and CW voids", () => {
  const result = convertCircuitJsonToFlattenJs(
    mspm0g3507 as AnyCircuitElement[],
    { layer: "top", strict: true },
  )
  const pours = result.elements.filter(
    (e) => e.elementType === "pcb_copper_pour" || e.elementType === "pcb_board",
  )
  expect(pours.length).toBeGreaterThan(10)
  for (const el of pours) {
    for (const shape of el.shapes) {
      const faces = [...shape.faces]
      expect(faces[0]!.orientation()).toBe(ORIENTATION.CCW)
      for (const hole of faces.slice(1)) {
        expect(hole.orientation()).toBe(ORIENTATION.CW)
      }
    }
  }
})
