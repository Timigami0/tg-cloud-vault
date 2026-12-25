/// <reference types="node" />
import { createHash, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { Sha256 } from "./index.js";

const reference = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");

function hashInPieces(data: Uint8Array, cuts: number[]): string {
  const hash = new Sha256();
  let from = 0;
  for (const to of [...cuts, data.length]) {
    hash.update(data.subarray(from, to));
    from = to;
  }
  return hash.digestHex();
}

describe("Sha256", () => {
  it("matches the empty and abc vectors", () => {
    expect(new Sha256().digestHex()).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
    expect(new Sha256().update(new TextEncoder().encode("abc")).digestHex()).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("matches node:crypto for every size up to three blocks", () => {
    for (let size = 0; size <= 200; size++) {
      const data = randomBytes(size);
      expect(new Sha256().update(data).digestHex(), `size ${size}`).toBe(reference(data));
    }
  });

  it("matches node:crypto for every split point", () => {
    const data = randomBytes(200);
    for (let cut = 0; cut <= data.length; cut++) {
      expect(hashInPieces(data, [cut]), `cut ${cut}`).toBe(reference(data));
    }
  });

  it("matches node:crypto for many uneven pieces of a larger input", () => {
    const data = randomBytes(300_007);
    for (const step of [1, 7, 63, 64, 65, 1000, 65_537]) {
      const cuts: number[] = [];
      for (let at = step; at < data.length; at += step) cuts.push(at);
      expect(hashInPieces(data, cuts), `step ${step}`).toBe(reference(data));
    }
  });

  it("does not depend on the caller keeping the buffer unchanged", () => {
    const data = new Uint8Array(10).fill(1);
    const expected = reference(data);
    const hash = new Sha256().update(data);
    data.fill(2);
    expect(hash.digestHex()).toBe(expected);
  });

  it("refuses to be reused after the digest", () => {
    const hash = new Sha256();
    hash.digestHex();
    expect(() => hash.update(new Uint8Array(1))).toThrow();
    expect(() => hash.digestHex()).toThrow();
  });
});
