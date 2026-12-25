import type { TestProject } from "vitest/node";
import { startTestServer } from "./test-server.test-helper.js";

export default async function setup(project: TestProject) {
  const server = await startTestServer();
  project.provide("pgAdminUrl", server.url);
  return () => server.stop();
}
