import crypto from "node:crypto";
import http from "node:http";
import open from "open";
import { saveTokens } from "./tokenStore.js";
import type { Config, TokenData } from "./types.js";

const AUTHORIZATION_ENDPOINT = "https://www.linkedin.com/oauth/v2/authorization";
const TOKEN_ENDPOINT = "https://www.linkedin.com/oauth/v2/accessToken";
const USERINFO_ENDPOINT = "https://api.linkedin.com/v2/userinfo";
const SCOPES = "openid profile email w_member_social";
const CALLBACK_TIMEOUT_MS = 5 * 60_000;

interface TokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  refresh_token_expires_in?: number;
  scope: string;
}

interface UserInfoResponse {
  sub: string;
}

function waitForCallback(
  port: number,
  expectedState: string
): Promise<{ code: string }> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url ?? "/", `http://localhost:${port}`);
      const error = url.searchParams.get("error");
      const errorDescription = url.searchParams.get("error_description");
      const code = url.searchParams.get("code");
      const state = url.searchParams.get("state");

      if (error) {
        res.writeHead(400, { "Content-Type": "text/html" });
        res.end(`<html><body><h3>LinkedIn login failed</h3><p>${error}: ${errorDescription ?? ""}</p></body></html>`);
        server.close();
        reject(new Error(`LinkedIn denied the request: ${error} ${errorDescription ?? ""}`.trim()));
        return;
      }

      if (!code || state !== expectedState) {
        res.writeHead(400, { "Content-Type": "text/html" });
        res.end("<html><body><h3>Invalid login callback</h3></body></html>");
        server.close();
        reject(new Error("OAuth callback missing code or state mismatch."));
        return;
      }

      res.writeHead(200, { "Content-Type": "text/html" });
      res.end("<html><body><h3>Login successful</h3><p>You can close this tab and return to Claude.</p></body></html>");
      server.close();
      resolve({ code });
    });

    server.on("error", (err: NodeJS.ErrnoException) => {
      if (err.code === "EADDRINUSE") {
        reject(
          new Error(
            `Port ${port} is already in use. Close whatever's using it, or set LINKEDIN_REDIRECT_URI to a different port that matches your LinkedIn app's configured redirect URI.`
          )
        );
      } else {
        reject(err);
      }
    });

    const timeout = setTimeout(() => {
      server.close();
      reject(new Error("Login timed out waiting for the LinkedIn redirect."));
    }, CALLBACK_TIMEOUT_MS);
    timeout.unref();

    server.listen(port);
  });
}

async function exchangeCodeForToken(
  config: Config,
  code: string
): Promise<TokenResponse> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: config.redirectUri,
    client_id: config.clientId,
    client_secret: config.clientSecret,
  });

  const response = await fetch(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      `Token exchange failed (${response.status}): ${JSON.stringify(payload)}`
    );
  }
  return payload as TokenResponse;
}

async function fetchUserInfo(accessToken: string): Promise<UserInfoResponse> {
  const response = await fetch(USERINFO_ENDPOINT, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      `Failed to fetch LinkedIn userinfo (${response.status}): ${JSON.stringify(payload)}`
    );
  }
  return payload as UserInfoResponse;
}

export async function performLogin(config: Config): Promise<TokenData> {
  const state = crypto.randomBytes(16).toString("hex");

  const authUrl = new URL(AUTHORIZATION_ENDPOINT);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", config.clientId);
  authUrl.searchParams.set("redirect_uri", config.redirectUri);
  authUrl.searchParams.set("scope", SCOPES);
  authUrl.searchParams.set("state", state);

  const callbackPromise = waitForCallback(config.oauthPort, state);

  await open(authUrl.toString());

  const { code } = await callbackPromise;
  const tokenResponse = await exchangeCodeForToken(config, code);
  const userInfo = await fetchUserInfo(tokenResponse.access_token);

  const now = Date.now();
  const tokenData: TokenData = {
    accessToken: tokenResponse.access_token,
    expiresAt: now + tokenResponse.expires_in * 1000,
    refreshToken: tokenResponse.refresh_token,
    refreshTokenExpiresAt: tokenResponse.refresh_token_expires_in
      ? now + tokenResponse.refresh_token_expires_in * 1000
      : undefined,
    scope: tokenResponse.scope,
    memberId: userInfo.sub,
    personUrn: `urn:li:person:${userInfo.sub}`,
    obtainedAt: now,
  };

  saveTokens(config.tokenStorePath, tokenData);
  return tokenData;
}
