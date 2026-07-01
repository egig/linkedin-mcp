export interface TokenData {
  accessToken: string;
  expiresAt: number;
  refreshToken?: string;
  refreshTokenExpiresAt?: number;
  scope: string;
  memberId: string;
  personUrn: string;
  obtainedAt: number;
}

export class LinkedInApiError extends Error {
  readonly status: number;
  readonly linkedinMessage: string;
  readonly body: unknown;

  constructor(status: number, linkedinMessage: string, body: unknown) {
    super(`LinkedIn API error (${status}): ${linkedinMessage}`);
    this.name = "LinkedInApiError";
    this.status = status;
    this.linkedinMessage = linkedinMessage;
    this.body = body;
  }
}

export interface Config {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  oauthPort: number;
  apiVersion: string;
  tokenStorePath: string;
}
