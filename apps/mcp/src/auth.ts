import jwt, { type JwtPayload } from "jsonwebtoken";

import {
  OAuthError,
  OAuthErrorCode,
  type AuthInfo
} from "@modelcontextprotocol/server";

import {
  hostHeaderValidation,
  requireBearerAuth,
  type OAuthTokenVerifier
} from "@modelcontextprotocol/express";

import { User } from "../../api/src/models/User.js";

const verifier: OAuthTokenVerifier = {
  async verifyAccessToken(token: string): Promise<AuthInfo> {
    const secret = process.env.JWT_SECRET;

    if (!secret || secret.length < 32) {
      throw new OAuthError(
        OAuthErrorCode.InvalidToken,
        "Twiggy authentication is not configured"
      );
    }

    let claims: string | JwtPayload;

    try {
      claims = jwt.verify(token, secret, {
        algorithms: ["HS256"]
      });
    } catch {
      throw new OAuthError(
        OAuthErrorCode.InvalidToken,
        "Invalid or expired Twiggy token"
      );
    }

    if (
      typeof claims === "string" ||
      typeof claims.sub !== "string" ||
      typeof claims.exp !== "number"
    ) {
      throw new OAuthError(
        OAuthErrorCode.InvalidToken,
        "Invalid token claims"
      );
    }

    const userExists = await User.exists({
      _id: claims.sub
    });

    if (!userExists) {
      throw new OAuthError(
        OAuthErrorCode.InvalidToken,
        "Twiggy user no longer exists"
      );
    }

    return {
      token,
      clientId: claims.sub,
      scopes: ["mcp"],
      expiresAt: claims.exp,
      extra: {
        userId: claims.sub
      }
    };
  }
};

export const mcpAuthMiddleware = requireBearerAuth({
  verifier,
  requiredScopes: ["mcp"]
});

const allowedHosts = (
  process.env.MCP_ALLOWED_HOSTS ??
  "localhost,127.0.0.1,[::1]"
)
  .split(",")
  .map(host => host.trim())
  .filter(Boolean);

export const mcpHostGuard = hostHeaderValidation(allowedHosts);
