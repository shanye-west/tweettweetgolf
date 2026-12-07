import { cert, initializeApp } from "firebase-admin/app";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
const { projectId, requireProject } = require("./project.cjs");

export function initializeTweetTweetGolfAdmin(requireKey = false) {
  const keyPath = resolve(__dirname, "../service-account.json");
  if (!requireKey && !existsSync(keyPath)) return initializeApp({ projectId });

  const key = JSON.parse(readFileSync(keyPath, "utf8"));
  requireProject(key.project_id);
  return initializeApp({ projectId, credential: cert(key) });
}
