import { LinkedInApiError } from "./types.js";

const API_BASE = "https://api.linkedin.com";

const EXTENSION_TO_MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
};

export function mimeTypeForExtension(filenameOrUrl: string): string {
  const match = /\.[a-zA-Z0-9]+$/.exec(filenameOrUrl.split("?")[0] ?? "");
  const ext = match ? match[0].toLowerCase() : "";
  const mime = EXTENSION_TO_MIME[ext];
  if (!mime) {
    throw new Error(
      `Unsupported image type "${ext || "(none)"}". Supported formats: PNG, JPG, GIF.`
    );
  }
  return mime;
}

async function linkedinFetch(
  path: string,
  accessToken: string,
  apiVersion: string,
  init: RequestInit = {}
): Promise<Response> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Linkedin-Version": apiVersion,
      "X-Restli-Protocol-Version": "2.0.0",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const message =
      (body as { message?: string }).message ?? response.statusText;
    throw new LinkedInApiError(response.status, message, body);
  }

  return response;
}

export async function initializeImageUpload(
  accessToken: string,
  personUrn: string,
  apiVersion: string
): Promise<{ uploadUrl: string; image: string }> {
  const response = await linkedinFetch(
    "/rest/images?action=initializeUpload",
    accessToken,
    apiVersion,
    {
      method: "POST",
      body: JSON.stringify({
        initializeUploadRequest: { owner: personUrn },
      }),
    }
  );
  const payload = (await response.json()) as {
    value: { uploadUrl: string; image: string };
  };
  return payload.value;
}

export async function uploadImageBinary(
  uploadUrl: string,
  accessToken: string,
  bytes: Uint8Array,
  contentType: string
): Promise<void> {
  const response = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": contentType,
    },
    body: bytes,
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(
      `Image binary upload failed (${response.status}): ${text || response.statusText}`
    );
  }
}

export interface CreatePostParams {
  commentary: string;
  imageUrn: string;
  altText?: string;
  visibility: "PUBLIC" | "CONNECTIONS";
}

export async function createImagePost(
  accessToken: string,
  personUrn: string,
  params: CreatePostParams,
  apiVersion: string
): Promise<{ postId: string }> {
  const response = await linkedinFetch("/rest/posts", accessToken, apiVersion, {
    method: "POST",
    body: JSON.stringify({
      author: personUrn,
      commentary: params.commentary,
      visibility: params.visibility,
      distribution: {
        feedDistribution: "MAIN_FEED",
        targetEntities: [],
        thirdPartyDistributionChannels: [],
      },
      content: {
        media: {
          id: params.imageUrn,
          ...(params.altText ? { altText: params.altText } : {}),
        },
      },
      lifecycleState: "PUBLISHED",
      isReshareDisabledByAuthor: false,
    }),
  });

  const postId = response.headers.get("x-restli-id");
  if (!postId) {
    throw new Error(
      "LinkedIn returned a success response but no x-restli-id header was present."
    );
  }
  return { postId };
}
