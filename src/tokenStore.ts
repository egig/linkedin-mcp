import fs from "node:fs";
import path from "node:path";
import type { TokenData } from "./types.js";

const EXPIRY_SKEW_MS = 60_000;

export function loadTokens(tokenStorePath: string): TokenData | null {
  try {
    const raw = fs.readFileSync(tokenStorePath, "utf8");
    return JSON.parse(raw) as TokenData;
  } catch {
    return null;
  }
}

export function saveTokens(tokenStorePath: string, data: TokenData): void {
  const dir = path.dirname(tokenStorePath);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.writeFileSync(tokenStorePath, JSON.stringify(data, null, 2), { mode: 0o600 });
  fs.chmodSync(tokenStorePath, 0o600);
}

export function clearTokens(tokenStorePath: string): void {
  try {
    fs.unlinkSync(tokenStorePath);
  } catch {
    // already absent -- nothing to do
  }
}

export function isTokenValid(data: TokenData): boolean {
  return Date.now() < data.expiresAt - EXPIRY_SKEW_MS;
}
