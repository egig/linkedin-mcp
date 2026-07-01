import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { performLogin } from "../auth.js";
import { loadConfig } from "../config.js";
import { isTokenValid, loadTokens } from "../tokenStore.js";

export function registerLoginTool(server: McpServer): void {
  server.registerTool(
    "linkedin_login",
    {
      title: "Log in with LinkedIn",
      description:
        "Authenticate with LinkedIn via OAuth. Opens a browser for the user to log in and grant permissions. " +
        "Only needed once -- tokens persist across sessions -- unless the token has expired or `force` is set.",
      inputSchema: {
        force: z
          .boolean()
          .optional()
          .describe("Re-authenticate even if a valid session already exists."),
      },
    },
    async ({ force }) => {
      try {
        const config = loadConfig();

        if (!force) {
          const existing = loadTokens(config.tokenStorePath);
          if (existing && isTokenValid(existing)) {
            return {
              content: [
                {
                  type: "text" as const,
                  text: `Already logged in as LinkedIn member ${existing.memberId} (token valid until ${new Date(
                    existing.expiresAt
                  ).toISOString()}). Pass force: true to re-authenticate.`,
                },
              ],
            };
          }
        }

        const tokenData = await performLogin(config);
        return {
          content: [
            {
              type: "text" as const,
              text: `Logged in to LinkedIn as member ${tokenData.memberId}. Token valid until ${new Date(
                tokenData.expiresAt
              ).toISOString()}.`,
            },
          ],
        };
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: `LinkedIn login failed: ${(error as Error).message}`,
            },
          ],
        };
      }
    }
  );
}
