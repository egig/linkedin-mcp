import os from "node:os";
import path from "node:path";
import type { Config } from "./types.js";

const DEFAULT_REDIRECT_URI = "http://localhost:3000/callback";
const DEFAULT_API_VERSION = "202606";

/**
 * Reads configuration from process.env. Throws a descriptive error if a
 * required variable is missing -- callers (tool handlers) should catch this
 * and surface it as an isError result rather than letting it crash the
 * process, since env vars are only known once the MCP client actually
 * invokes a tool with its configured env block.
 */
export function loadConfig(): Config {
  const clientId = process.env.LINKEDIN_CLIENT_ID;
  const clientSecret = process.env.LINKEDIN_CLIENT_SECRET;

  if (!clientId) {
    throw new Error(
      "LINKEDIN_CLIENT_ID is not set. Add it to this MCP server's env config."
    );
  }
  if (!clientSecret) {
    throw new Error(
      "LINKEDIN_CLIENT_SECRET is not set. Add it to this MCP server's env config."
    );
  }

  const redirectUri = process.env.LINKEDIN_REDIRECT_URI || DEFAULT_REDIRECT_URI;
  let oauthPort: number;
  try {
    oauthPort = Number(new URL(redirectUri).port) || 3000;
  } catch {
    throw new Error(
      `LINKEDIN_REDIRECT_URI is not a valid URL: "${redirectUri}"`
    );
  }

  const apiVersion = process.env.LINKEDIN_API_VERSION || DEFAULT_API_VERSION;
  const tokenStorePath =
    process.env.LINKEDIN_TOKEN_STORE_PATH ||
    path.join(os.homedir(), ".linkedin-mcp", "tokens.json");

  return { clientId, clientSecret, redirectUri, oauthPort, apiVersion, tokenStorePath };
}
