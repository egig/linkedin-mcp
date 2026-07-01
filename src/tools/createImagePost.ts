import fs from "node:fs";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { loadConfig } from "../config.js";
import { isTokenValid, loadTokens } from "../tokenStore.js";
import {
  createImagePost as createImagePostRequest,
  initializeImageUpload,
  mimeTypeForExtension,
  uploadImageBinary,
} from "../linkedin.js";
import { LinkedInApiError } from "../types.js";

function errorText(message: string) {
  return { isError: true as const, content: [{ type: "text" as const, text: message }] };
}

function formatLinkedInError(error: LinkedInApiError): string {
  const hint =
    error.status === 401 || error.status === 403
      ? " Try running linkedin_login again."
      : "";
  return `${error.message}.${hint}`;
}

export function registerCreateImagePostTool(server: McpServer): void {
  server.registerTool(
    "create_image_post",
    {
      title: "Create a LinkedIn image post",
      description:
        "Publish an image with text to the logged-in user's personal LinkedIn feed. " +
        "Requires linkedin_login to have been run first. Provide exactly one of imagePath or imageUrl.",
      inputSchema: {
        text: z.string().min(1).max(3000).describe("The post commentary/text."),
        imagePath: z.string().optional().describe("Local filesystem path to the image."),
        imageUrl: z.string().url().optional().describe("Remote URL of the image to fetch and post."),
        altText: z.string().optional().describe("Alt text for accessibility."),
        visibility: z
          .enum(["PUBLIC", "CONNECTIONS"])
          .optional()
          .default("PUBLIC")
          .describe("Post visibility."),
      },
    },
    async ({ text, imagePath, imageUrl, altText, visibility }) => {
      if (!imagePath && !imageUrl) {
        return errorText("Provide either imagePath or imageUrl.");
      }
      if (imagePath && imageUrl) {
        return errorText("Provide only one of imagePath or imageUrl, not both.");
      }

      let config;
      try {
        config = loadConfig();
      } catch (error) {
        return errorText((error as Error).message);
      }

      const tokens = loadTokens(config.tokenStorePath);
      if (!tokens || !isTokenValid(tokens)) {
        return errorText(
          "Not logged in (or token expired). Call linkedin_login first, then retry."
        );
      }

      let bytes: Uint8Array;
      let contentType: string;
      try {
        if (imagePath) {
          bytes = fs.readFileSync(imagePath);
          contentType = mimeTypeForExtension(imagePath);
        } else {
          const response = await fetch(imageUrl!);
          if (!response.ok) {
            return errorText(
              `Failed to download image from imageUrl (${response.status}).`
            );
          }
          bytes = new Uint8Array(await response.arrayBuffer());
          const headerType = response.headers.get("content-type");
          contentType =
            headerType && headerType.startsWith("image/")
              ? headerType
              : mimeTypeForExtension(imageUrl!);
        }
      } catch (error) {
        const err = error as NodeJS.ErrnoException;
        if (err.code === "ENOENT") {
          return errorText(`Image file not found: ${imagePath}`);
        }
        return errorText(`Failed to read image: ${err.message}`);
      }

      try {
        const { uploadUrl, image } = await initializeImageUpload(
          tokens.accessToken,
          tokens.personUrn,
          config.apiVersion
        );
        await uploadImageBinary(uploadUrl, tokens.accessToken, bytes, contentType);
        const { postId } = await createImagePostRequest(
          tokens.accessToken,
          tokens.personUrn,
          { commentary: text, imageUrn: image, altText, visibility },
          config.apiVersion
        );

        const feedUrl = `https://www.linkedin.com/feed/update/${postId}/`;
        return {
          content: [
            {
              type: "text" as const,
              text: `Post published. ID: ${postId}\nBest-effort feed URL: ${feedUrl}`,
            },
          ],
        };
      } catch (error) {
        if (error instanceof LinkedInApiError) {
          return errorText(formatLinkedInError(error));
        }
        console.error(error);
        return errorText(`Failed to create post: ${(error as Error).message}`);
      }
    }
  );
}
