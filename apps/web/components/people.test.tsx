import type { PersonSummary } from "@tgcv/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createApi } from "../lib/api";
import { ConfirmMerge, PeopleGrid, PersonHeader } from "./People";
import { PhotosSection } from "./PhotosSection";
import { UploadItems } from "./UploadPanel";

const none = () => {};
const html = (node: React.ReactNode) => renderToStaticMarkup(node);
const person = (over: Partial<PersonSummary> = {}): PersonSummary => ({
  id: "p1", name: null, faceCount: 2, photoCount: 2, thumbnailUrl: null, ...over,
});
const api = createApi({ fetch: async () => new Response("{}"), apiBase: "", onUnauthorized: none });

describe("PhotosSection", () => {
  it("offers All photos and People, starting on the photos", () => {
    const page = html(
      <PhotosSection
        api={api} version={0} deleted={new Set()} selected={new Set()}
        onToggle={none} onDownload={none} onDelete={none}
      />,
    );
    expect(page).toMatch(/aria-pressed="true"[^>]*>All photos/);
    expect(page).toMatch(/aria-pressed="false"[^>]*>People/);
  });
});

describe("PeopleGrid", () => {
  it("shows each person's cover, name and photo count", () => {
    const page = html(
      <PeopleGrid
        people={[
          person({ name: "Grandma", thumbnailUrl: "https://r2.example.test/t" }),
          person({ id: "p2", photoCount: 1 }),
        ]}
        onPick={none}
      />,
    );
    expect(page).toContain('src="https://r2.example.test/t"');
    expect(page).toContain("Grandma");
    expect(page).toContain("2 photos");
    expect(page).toContain("Unnamed");
    expect(page).toContain("1 photo<");
    expect(page.match(/<button/g)).toHaveLength(2);
  });
});

describe("PersonHeader", () => {
  const view = (canMerge: boolean) =>
    html(
      <PersonHeader
        person={person({ name: "Sam" })} canMerge={canMerge} merging={false}
        onBack={none} onRename={none} onToggleMerge={none}
      />,
    );

  it("has a way back and a labelled name field holding the name", () => {
    const page = view(true);
    expect(page).toContain('aria-label="Back to people"');
    expect(page).toContain('for="person-name"');
    expect(page).toContain('value="Sam"');
    expect(page).toContain('maxLength="100"');
    expect(page).toContain("Merge");
  });

  it("offers no merge when there is nobody else", () => {
    expect(view(false)).not.toContain("Merge");
  });
});

describe("ConfirmMerge", () => {
  it("says who goes into whom before anything happens", () => {
    const page = html(
      <ConfirmMerge
        target={person({ name: "Sam" })} source={person({ id: "p2", photoCount: 3 })}
        onConfirm={none} onCancel={none}
      />,
    );
    expect(page).toContain('role="alertdialog"');
    expect(page).toContain("Merge Unnamed (3 photos) into Sam?");
    expect(page).toContain("cannot be undone");
  });
});

describe("upload stage", () => {
  it("says it is looking for faces", () => {
    const items = [{ key: 1, name: "a.jpg", stage: "faces" as const, fraction: 1 }];
    expect(html(<UploadItems items={items} />)).toContain("Looking for faces");
  });
});
