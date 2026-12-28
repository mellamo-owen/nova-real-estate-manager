import { neon } from "@neondatabase/serverless";
import { createRemoteJWKSet, jwtVerify } from "jose";

class AuthError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

let jwks;
let jwksIssuer;

function authConfig() {
  const base = process.env.NEON_AUTH_BASE_URL;
  if (!base) throw new AuthError(503, "Authentication is not configured.");
  const issuer = new URL(base).origin;
  if (!jwks || jwksIssuer !== issuer) {
    jwks = createRemoteJWKSet(new URL(base.replace(/\/$/, "") + "/.well-known/jwks.json"));
    jwksIssuer = issuer;
  }
  return { issuer };
}

export async function requireIdentity(req) {
  if (!process.env.DATABASE_URL) throw new AuthError(503, "Database is not configured.");
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) throw new AuthError(401, "Sign in is required.");

  const config = authConfig();
  let payload;
  try {
    ({ payload } = await jwtVerify(token, jwks, { issuer: config.issuer }));
  } catch {
    throw new AuthError(401, "Your session is invalid or has expired. Please sign in again.");
  }
  if (typeof payload.sub !== "string" || !payload.sub) {
    throw new AuthError(401, "Your authentication session is invalid.");
  }

  const sql = neon(process.env.DATABASE_URL);
  const authRows = await sql`
    SELECT id, name, email, "emailVerified"
    FROM neon_auth."user"
    WHERE id = ${payload.sub}::uuid
    LIMIT 1
  `;
  if (!authRows.length || authRows[0].emailVerified !== true) {
    throw new AuthError(403, "Verify your email address before accessing Nova.");
  }
  return { sql, authUser: authRows[0], payload };
}

export async function requireUser(req, allowedRoles = null) {
  const identity = await requireIdentity(req);
  const profiles = await identity.sql`
    SELECT id, full_name, email, phone, role, is_active, profile_photo_key
    FROM app_users
    WHERE auth_subject = ${identity.payload.sub}
    LIMIT 1
  `;
  if (!profiles.length) throw new AuthError(403, "Your Nova profile has not been registered yet.");
  const user = profiles[0];
  if (!user.is_active) throw new AuthError(403, "This account is currently inactive.");
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    throw new AuthError(403, "You do not have permission to access this resource.");
  }
  return { ...identity, user };
}

export async function optionalUser(req) {
  if (!(req.headers.authorization || "").trim()) return null;
  return requireUser(req);
}

export function sendAuthError(res, error) {
  if (!error?.status) return false;
  res.status(error.status).json({ error: error.message });
  return true;
}
