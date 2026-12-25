"use client";

import { FileBrowser, type BrowserProps } from "./FileBrowser";

/** Everything under the Photos tab. CARD-006 adds its People sub-tab here. */
export function PhotosSection(props: BrowserProps) {
  return <FileBrowser category="photos" {...props} />;
}
