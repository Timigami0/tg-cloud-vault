import { describe, expect, it } from "vitest";
import { choosePerson, isFaceInput } from "./faces.js";

describe("choosePerson", () => {
  it("takes the nearest person within 0.55, whatever the order", () => {
    const people = [{ id: "far", distance: 0.5 }, { id: "near", distance: 0.2 }];
    expect(choosePerson(people)).toBe("near");
    expect(choosePerson([...people].reverse())).toBe("near");
  });

  it("counts exactly 0.55 as the same person", () => {
    expect(choosePerson([{ id: "a", distance: 0.55 }])).toBe("a");
  });

  it("asks for a new person when nobody is close enough, or nobody exists", () => {
    expect(choosePerson([{ id: "a", distance: 0.5501 }])).toBeNull();
    expect(choosePerson([])).toBeNull();
  });
});

describe("isFaceInput", () => {
  const face = { embedding: Array(128).fill(0.1), box: { x: 0, y: 1, width: 2, height: 3 } };

  it("accepts 128 finite numbers and a box", () => {
    expect(isFaceInput(face)).toBe(true);
  });

  it("rejects other lengths, non-finite numbers and negative boxes", () => {
    const bad = [
      null,
      { ...face, embedding: face.embedding.slice(1) },
      { ...face, embedding: [...face.embedding.slice(1), Number.NaN] },
      { ...face, embedding: [...face.embedding.slice(1), 101] },
      { ...face, box: { ...face.box, x: -1 } },
      { ...face, box: { ...face.box, width: Number.POSITIVE_INFINITY } },
      { ...face, box: undefined },
    ];
    for (const value of bad) expect(isFaceInput(value), JSON.stringify(value)).toBe(false);
  });
});
