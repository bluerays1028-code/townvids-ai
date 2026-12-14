import crypto from "crypto";

/** Thrown when a stored token cannot be decrypted or is missing. */
export class TokenDecryptError extends Error {
  constructor(message = "Session expired — please reconnect your account.") {
    super(message);
    this.name = "TokenDecryptError";
  }
}

function hash(secret: string) {
  return crypto.createHash("sha256").update(secret).digest();
}

/**
 * The encryption secret. A dedicated key is read first, then the older
 * APP_SECRET name, so old data still opens. Read at request time only.
 */
function primarySecret() {
  return (
    process.env.SECRET_KEY ||
    process.env.TOKEN_ENCRYPTION_KEY ||
    process.env.APP_SECRET ||
    "dev-secret"
  );
}

/** Encrypt with the first key. Decrypt tries every key, so a renamed key still works. */
function keyCandidates(): Buffer[] {
  const values = [
    primarySecret(),
    process.env.SECRET_KEY || "",
    process.env.TOKEN_ENCRYPTION_KEY || "",
    process.env.APP_SECRET || "",
    "dev-secret",
  ].filter(Boolean);
  return Array.from(new Set(values)).map(hash);
}

export function encryptSecret(plain: string): string {
  if (!plain) return "";
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", keyCandidates()[0], iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `v1.${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${enc.toString("base64url")}`;
}

function tryDecrypt(value: string, key: Buffer): string {
  const [, ivS, tagS, dataS] = value.split(".");
  if (!ivS || !tagS || !dataS) throw new Error("Malformed encrypted value");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivS, "base64url"));
  decipher.setAuthTag(Buffer.from(tagS, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(dataS, "base64url")), decipher.final()]).toString("utf8");
}

/** Never throws. Use for settings, where an empty value means "not set". */
export function decryptSecret(value: string): string {
  if (!value || !value.startsWith("v1.")) return value || "";
  for (const key of keyCandidates()) {
    try {
      return tryDecrypt(value, key);
    } catch {
      continue;
    }
  }
  return "";
}

/**
 * Strict decrypt for OAuth tokens. Throws TokenDecryptError on a bad
 * signature, so the caller can mark the account as needing a reconnect
 * instead of sending a broken token to the platform.
 */
export function decryptToken(value: string): string {
  if (!value) throw new TokenDecryptError();
  if (!value.startsWith("v1.")) return value; // older rows stored plain text
  for (const key of keyCandidates()) {
    try {
      const plain = tryDecrypt(value, key);
      if (plain) return plain;
    } catch {
      continue;
    }
  }
  throw new TokenDecryptError();
}

export function maskSecret(v: string) {
  if (!v) return "";
  return v.length <= 8 ? "••••" : `${v.slice(0, 4)}••••${v.slice(-4)}`;
}
