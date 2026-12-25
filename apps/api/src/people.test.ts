import { randomUUID } from "node:crypto";
import type { PersonListResponse, PersonSummary } from "@tgcv/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ORIGIN, reply, startApp, type TestApp } from "./app.test-helper.js";

let t: TestApp;

beforeAll(async () => {
  t = await startApp();
});
beforeEach(async () => {
  await t.reset();
});
afterAll(async () => {
  await t.close();
});

/** A descriptor that differs from zero in one place, so distances are easy to read. */
function face(value: number, at = 0) {
  const embedding = Array<number>(128).fill(0);
  embedding[at] = value;
  return { embedding, box: { x: 1, y: 2, width: 30, height: 40 } };
}
const alice = face(0);
const bob = face(5, 1);

let seeded = 0;
const photo = (extra: { status?: string; category?: string } = {}) =>
  t.seed([`photo ${++seeded}`], { name: `p${seeded}.jpg`, category: "photos", ...extra });

const save = (id: string, faces: unknown[]) => t.api("POST", `/files/${id}/faces`, { faces });

async function photoWith(...faces: ReturnType<typeof face>[]) {
  const id = await photo();
  expect((await save(id, faces)).status).toBe(204);
  return id;
}

async function people(): Promise<PersonSummary[]> {
  const response = await t.api("GET", "/people");
  expect(response.status).toBe(200);
  return ((await response.json()) as PersonListResponse).people;
}

const personRows = () => t.db.query<{ id: string }>("SELECT id FROM people");
const assigned = (fileId: string) =>
  t.db.query<{ person_id: string }>(
    "SELECT person_id FROM faces WHERE file_id = $1 ORDER BY box_x, person_id",
    [fileId],
  );
const personOf = async (fileId: string) => (await assigned(fileId))[0]!.person_id;
const filesOf = async (id: string, query = "") =>
  reply(t.api("GET", `/people/${id}/files${query}`));

describe("access", () => {
  const id = randomUUID();
  const routes: [string, string][] = [
    ["POST", `/files/${id}/faces`],
    ["GET", "/people"],
    ["GET", `/people/${id}/files`],
    ["PATCH", `/people/${id}`],
    ["POST", `/people/${id}/merge`],
  ];

  it("requires the session cookie, and the Origin on anything but GET", async () => {
    for (const [method, path] of routes) {
      const anonymous = await fetch(`${t.base}${path}`, { method, headers: { origin: ORIGIN } });
      expect(anonymous.status, `${method} ${path}`).toBe(401);
      if (method === "GET") continue;
      const foreign = await fetch(`${t.base}${path}`, {
        method,
        headers: { cookie: t.cookie, origin: "https://evil.example.test" },
      });
      expect(foreign.status, `${method} ${path}`).toBe(403);
    }
  });
});

describe("POST /files/:id/faces", () => {
  it("rejects malformed faces and stores nothing", async () => {
    const id = await photo();
    const bad: unknown[] = [
      {},
      { faces: [{ ...alice, embedding: alice.embedding.slice(1) }] },
      { faces: [{ ...alice, embedding: [...alice.embedding, 0] }] },
      { faces: [face(101)] },
      { faces: [{ ...alice, box: { ...alice.box, x: -1 } }] },
      { faces: [{ embedding: alice.embedding }] },
      { faces: Array(51).fill(alice) },
      `{"faces":[{"embedding":[1e999${",0".repeat(127)}],"box":{"x":0,"y":0,"width":1,"height":1}}]}`,
    ];
    for (const body of bad) {
      const response = await t.api("POST", `/files/${id}/faces`, body);
      expect(response.status, JSON.stringify(body).slice(0, 80)).toBe(400);
    }
    expect(await personRows()).toEqual([]);
  });

  it("accepts 50 faces with long numbers, past the usual JSON limit", async () => {
    const many = { ...alice, embedding: Array(128).fill(-0.012345678901234567) };
    const body = JSON.stringify({ faces: Array(50).fill(many) });
    expect(body.length).toBeGreaterThan(64 * 1024);
    expect((await save(await photo(), Array(50).fill(many))).status).toBe(204);
  });

  it("takes only complete, undeleted images", async () => {
    expect((await save(randomUUID(), [alice])).status).toBe(404);
    expect((await save("nonsense", [alice])).status).toBe(404);
    expect((await save(await photo({ status: "pending" }), [alice])).status).toBe(409);
    expect((await save(await photo({ category: "videos" }), [alice])).status).toBe(400);
    const gone = await photo();
    await t.api("DELETE", `/files/${gone}`);
    expect((await save(gone, [alice])).status).toBe(404);
    expect(await personRows()).toEqual([]);
  });
});

describe("clustering", () => {
  it("joins faces within 0.55 and starts a new person beyond it", async () => {
    const first = await photoWith(face(0));
    const near = await photoWith(face(0.5));
    const far = await photoWith(face(1.0, 1));
    expect(await personOf(near)).toBe(await personOf(first));
    expect(await personOf(far)).not.toBe(await personOf(first));
    expect(await personRows()).toHaveLength(2);
  });

  it("measures to the person's centroid, not to any one face", async () => {
    const first = await photoWith(face(0));
    await photoWith(face(0.5));
    // 0.75 from the first face, 0.5 from the centroid at 0.25.
    const third = await photoWith(face(0.75));
    expect(await personOf(third)).toBe(await personOf(first));
    // 0.56 past the centroid at 0.4167, though only 0.23 from the last face.
    expect(await personOf(await photoWith(face(0.98)))).not.toBe(await personOf(first));
  });

  it("never gives two faces of one photo to the same person", async () => {
    const first = await photoWith(face(0));
    const both = await photoWith(face(0.1), { ...face(0.2), box: { ...alice.box, x: 50 } });
    const [near, other] = (await assigned(both)).map((row) => row.person_id);
    expect(near).toBe(await personOf(first));
    expect(other).not.toBe(near);
    // Sent in the other order, both keep who they had.
    const before = await assigned(both);
    await save(both, [{ ...face(0.2), box: { ...alice.box, x: 50 } }, face(0.1)]);
    expect(await assigned(both)).toEqual(before);
  });

  it("keeps the same people when the same faces are sent again", async () => {
    const id = await photoWith(alice, bob);
    const before = await assigned(id);
    expect((await save(id, [alice, bob])).status).toBe(204);
    expect(await assigned(id)).toEqual(before);
    expect(await personRows()).toHaveLength(2);
  });

  it("replaces a file's faces and removes unnamed people left empty", async () => {
    const id = await photoWith(alice);
    await save(id, [bob]);
    expect(await personRows()).toHaveLength(1);
    expect(await people()).toMatchObject([{ faceCount: 1, photoCount: 1 }]);
    await save(id, []);
    expect(await personRows()).toEqual([]);
  });

  it("keeps a named person who is left without faces, but does not list them", async () => {
    const id = await photoWith(alice);
    await t.api("PATCH", `/people/${await personOf(id)}`, { name: "Alice" });
    await save(id, []);
    expect(await personRows()).toHaveLength(1);
    expect(await people()).toEqual([]);
  });

  it("makes one person when the same face arrives in parallel", async () => {
    const ids = await Promise.all(Array.from({ length: 8 }, () => photo()));
    const responses = await Promise.all(ids.map((id) => save(id, [alice])));
    expect(responses.map((response) => response.status)).toEqual(Array(8).fill(204));
    expect(await personRows()).toHaveLength(1);
  });
});

describe("GET /people", () => {
  it("counts faces and photos, gives a cover, and never an embedding", async () => {
    const one = await photoWith(alice, bob);
    const two = await photoWith(alice);
    await t.db.query(
      "INSERT INTO thumbnails (file_id, r2_key, width, height) VALUES ($1, 'thumbnails/x.webp', 1, 1)",
      [one],
    );
    const list = await people();
    const cover = "https://r2.example.test/thumbnails/x.webp?get";
    expect(list).toEqual([
      { id: await personOf(two), name: null, faceCount: 2, photoCount: 2, thumbnailUrl: cover },
      { id: expect.any(String), name: null, faceCount: 1, photoCount: 1, thumbnailUrl: cover },
    ]);
  });

  it("leaves out deleted photos, and people who have no other", async () => {
    const one = await photoWith(alice);
    const two = await photoWith(alice);
    const three = await photoWith(bob);
    await t.api("DELETE", `/files/${two}`);
    await t.api("DELETE", `/files/${three}`);
    const list = await people();
    expect(list).toMatchObject([{ id: await personOf(one), faceCount: 1, photoCount: 1 }]);
    expect(list).toHaveLength(1);
    expect((await filesOf(list[0]!.id)).files.map((file) => file.id)).toEqual([one]);
  });
});

describe("GET /people/:id/files", () => {
  it("pages through the person's photos, each once, without embeddings", async () => {
    const ids = [await photoWith(alice, bob), await photoWith(alice), await photoWith(alice)];
    await photoWith(bob);
    const person = await personOf(ids[1]!);
    const first = await filesOf(person, "?limit=2");
    const second = await filesOf(person, `?limit=2&cursor=${first.nextCursor}`);
    expect([...first.files, ...second.files].map((file) => file.id)).toEqual([...ids].reverse());
    expect(second.nextCursor).toBeNull();
    expect(JSON.stringify(first)).not.toContain("embedding");
  });

  it("answers 404 for an unknown person and 400 for a bad query", async () => {
    expect((await t.api("GET", `/people/${randomUUID()}/files`)).status).toBe(404);
    expect((await t.api("GET", "/people/nonsense/files")).status).toBe(404);
    const id = await personOf(await photoWith(alice));
    expect((await t.api("GET", `/people/${id}/files?limit=0`)).status).toBe(400);
  });
});

describe("PATCH /people/:id", () => {
  it("names, trims and unnames", async () => {
    const id = await personOf(await photoWith(alice));
    const rename = (name: unknown) => t.api("PATCH", `/people/${id}`, { name });
    expect((await rename("  Grandma  ")).status).toBe(204);
    expect((await people())[0]!.name).toBe("Grandma");
    expect((await rename(null)).status).toBe(204);
    expect((await people())[0]!.name).toBeNull();
    for (const bad of ["", "   ", "x".repeat(101), 3, undefined]) {
      expect((await rename(bad)).status, String(bad)).toBe(400);
    }
    expect((await rename("x".repeat(100))).status).toBe(204);
    expect((await t.api("PATCH", `/people/${randomUUID()}`, { name: "a" })).status).toBe(404);
  });
});

describe("POST /people/:id/merge", () => {
  const merge = (id: string, sourceId: string) =>
    t.api("POST", `/people/${id}/merge`, { sourceId });
  const name = (id: string, value: string) => t.api("PATCH", `/people/${id}`, { name: value });
  async function two() {
    const a = await photoWith(alice);
    const b = await photoWith(bob);
    return { a, b, target: await personOf(a), source: await personOf(b) };
  }

  it("moves the faces, deletes the source and takes its name if the target has none", async () => {
    const { b, target, source } = await two();
    await name(source, "Sam");
    expect((await merge(target, source)).status).toBe(204);
    expect(await people()).toMatchObject([{ id: target, name: "Sam", faceCount: 2, photoCount: 2 }]);
    expect(await personRows()).toEqual([{ id: target }]);
    // Sending the same faces again keeps the merge.
    await save(b, [bob]);
    expect(await personOf(b)).toBe(target);
  });

  it("keeps the target's name", async () => {
    const { target, source } = await two();
    await name(target, "Tara");
    await name(source, "Sam");
    await merge(target, source);
    expect((await people())[0]!.name).toBe("Tara");
  });

  it("rejects merging into itself and unknown ids", async () => {
    const { target, source } = await two();
    expect((await merge(target, target)).status).toBe(400);
    expect((await merge(target, target.toUpperCase())).status).toBe(400);
    expect((await merge(target, randomUUID())).status).toBe(404);
    expect((await merge(randomUUID(), source)).status).toBe(404);
    expect((await merge(target, "nonsense")).status).toBe(400);
    expect(await personRows()).toHaveLength(2);
  });
});
