import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ApiError } from "../lib/api";
import { summary } from "../lib/test-files.test-helper";
import { BrowseStatus } from "./BrowseStatus";
import { FileList } from "./FileList";
import { loginMessage, LoginScreen } from "./LoginScreen";
import { MediaGrid } from "./MediaGrid";
import { ConfirmDelete, SelectionBar } from "./SelectionBar";
import { nextTab, Tabs } from "./Tabs";
import { UploadItems } from "./UploadPanel";

const none = () => {};
const selection = { selected: new Set<string>(), onToggle: none };
const html = (node: React.ReactNode) => renderToStaticMarkup(node);

describe("LoginScreen", () => {
  it("has a labelled passcode field", () => {
    const page = html(<LoginScreen onLogin={async () => {}} />);
    expect(page).toContain('type="password"');
    expect(page).toContain('for="passcode"');
    expect(page).toContain("Sign in");
  });

  it("explains a wrong passcode and how long to wait", () => {
    expect(loginMessage(new ApiError(401, "wrong passcode"))).toBe("Wrong passcode.");
    expect(loginMessage(new ApiError(429, "too many attempts", 90))).toBe(
      "Too many attempts. Try again in 2 minutes.",
    );
    expect(loginMessage(new TypeError("Failed to fetch"))).toMatch("Could not reach the server");
  });
});

describe("Tabs", () => {
  it("renders the four tabs and marks the active one", () => {
    const page = html(<Tabs active="photos" onSelect={none} />);
    expect(page.match(/role="tab"/g)).toHaveLength(4);
    for (const label of ["Files", "Photos", "Videos", "Zipped"]) expect(page).toContain(label);
    expect(page).toMatch(/id="tab-photos"[^>]*aria-selected="true"/);
    expect(page).toMatch(/id="tab-files"[^>]*aria-selected="false"/);
  });

  it("moves with the arrow keys", () => {
    expect(nextTab("files", "ArrowRight")).toBe("photos");
    expect(nextTab("files", "ArrowLeft")).toBe("zipped");
    expect(nextTab("zipped", "ArrowRight")).toBe("files");
    expect(nextTab("videos", "Home")).toBe("files");
    expect(nextTab("videos", "End")).toBe("zipped");
    expect(nextTab("videos", "a")).toBeNull();
  });
});

describe("FileList", () => {
  it("shows name, size and date with labelled actions", () => {
    const page = html(
      <FileList files={[summary({ fileName: "report.pdf", size: 1_500_000 })]} {...selection}
        onDownload={none} onDelete={none} />,
    );
    for (const text of ["report.pdf", "1.5 MB", "2 Jan 2026"]) expect(page).toContain(text);
    for (const action of ["Select", "Download", "Delete"]) {
      expect(page).toContain(`aria-label="${action} report.pdf"`);
    }
  });

  it("disables the row actions while something else is running", () => {
    const actions = (busy: boolean) =>
      html(
        <FileList files={[summary()]} {...selection} busy={busy} onDownload={none} onDelete={none} />,
      ).match(/<button[^>]*disabled=""/g)?.length ?? 0;
    expect(actions(true)).toBe(2);
    expect(actions(false)).toBe(0);
  });
});

describe("MediaGrid", () => {
  it("shows lazy thumbnails, and a placeholder where there is none", () => {
    const page = html(
      <MediaGrid
        files={[
          summary({ id: "1", fileName: "a.jpg", thumbnailUrl: "https://r2.example.test/1" }),
          summary({ id: "2", fileName: "b.heic" }),
        ]}
        selected={new Set(["2"])}
        onToggle={none}
      />,
    );
    expect(page.match(/<img/g)).toHaveLength(1);
    expect(page).toContain('loading="lazy"');
    expect(page).toContain('src="https://r2.example.test/1"');
    expect(page).toContain('data-placeholder="true"');
    expect(page).toContain('aria-label="Select a.jpg"');
    expect(page.match(/checked=""/g)).toHaveLength(1);
  });
});

describe("BrowseStatus", () => {
  const props = { count: 0, loading: false, error: null, hasMore: false, onRetry: none, onLoadMore: none };
  it("has loading, empty, error and load-more states", () => {
    expect(html(<BrowseStatus {...props} loading />)).toContain("Loading");
    expect(html(<BrowseStatus {...props} />)).toContain("Nothing here yet");
    const failed = html(<BrowseStatus {...props} error="internal error" />);
    expect(failed).toContain('role="alert"');
    expect(failed).toContain("Try again");
    expect(failed).not.toContain("Nothing here yet");
    expect(html(<BrowseStatus {...props} count={50} hasMore />)).toContain("Load more");
    expect(html(<BrowseStatus {...props} count={1} />)).toBe("");
  });
});

describe("UploadItems", () => {
  it("shows each file's progress, duplicate notice or error", () => {
    const page = html(
      <UploadItems
        items={[
          { key: 1, name: "a", stage: "uploading", fraction: 0.4 },
          { key: 2, name: "b", stage: "duplicate", fraction: 1 },
          { key: 3, name: "c", stage: "error", fraction: 0, error: "This file is empty." },
        ]}
      />,
    );
    expect(page).toContain("Uploading 40%");
    expect(page).toContain('aria-label="Progress of a"');
    expect(page).toContain("Already in the library");
    expect(page).toContain("This file is empty.");
  });
});

describe("SelectionBar", () => {
  const props = { busy: null, error: null, onDownload: none, onDelete: none, onClear: none };

  it("is absent with nothing selected", () => {
    expect(html(<SelectionBar files={[]} {...props} />)).toBe("");
  });

  it("downloads one file directly and several as a ZIP", () => {
    const one = html(<SelectionBar files={[summary()]} {...props} />);
    expect(one).toContain("1 selected");
    expect(one).not.toContain("Download ZIP");
    expect(html(<SelectionBar files={[summary(), summary({ id: "2" })]} {...props} />)).toContain(
      "Download ZIP",
    );
  });

  it("refuses a ZIP over 500 MB and says why", () => {
    const big = [summary({ size: 400_000_000 }), summary({ id: "2", size: 200_000_000 })];
    const page = html(<SelectionBar files={big} {...props} />);
    expect(page).toContain("up to 500 MB");
    expect(page).toMatch(/<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*Download ZIP/);
  });

  it("asks before deleting", () => {
    const page = html(<ConfirmDelete files={[summary()]} onConfirm={none} onCancel={none} />);
    expect(page).toContain('role="alertdialog"');
    expect(page).toContain("Delete a.txt?");
    expect(page).toContain("Cancel");
  });
});
