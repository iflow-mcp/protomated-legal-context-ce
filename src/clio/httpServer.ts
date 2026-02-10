/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Protomated
 * Email: team@protomated.com
 * Website: protomated.com
 */
/**
 * Clio OAuth HTTP Server
 *
 * This module implements a minimal HTTP server to handle Clio OAuth 2.0 authorization flow.
 * It provides endpoints for initiating the OAuth flow and handling the callback from Clio.
 */

import http from 'http';
import url from 'url';
import { config } from "../config";
import { logger } from "../logger";
import { exchangeCodeForTokens, generateAuthorizationUrl } from "./oauthClient";
import { secureTokenStorage } from "./tokenStorage";

// Simple in-memory state store for CSRF protection
const stateStore: Map<string, { createdAt: number }> = new Map();

// Define helper functions to get paths
function getClioRedirectUri(): string {
  return config.clioRedirectUri || 'http://127.0.0.1:3001/clio/auth/callback';
}

function getAuthPath(): string {
  // Extract /clio/auth from /clio/auth/callback
  const redirectUri = getClioRedirectUri();
  const uri = new url.URL(redirectUri);
  return uri.pathname.replace('/callback', '');
}

function getCallbackPath(): string {
  // Get the full callback path
  const redirectUri = getClioRedirectUri();
  const uri = new url.URL(redirectUri);
  return uri.pathname;
}

// Clean up expired states (older than 10 minutes)
function cleanupExpiredStates() {
  const now = Date.now();
  for (const [state, { createdAt }] of stateStore.entries()) {
    if (now - createdAt > 10 * 60 * 1000) {
      stateStore.delete(state);
    }
  }
}

// Create state and store it
function createAndStoreState(): string {
  // Generate a random state value for CSRF protection
  const state = Math.random().toString(36).substring(2, 15) +
               Math.random().toString(36).substring(2, 15);

  // Store state with timestamp
  stateStore.set(state, { createdAt: Date.now() });

  // Schedule cleanup
  setTimeout(cleanupExpiredStates, 10 * 60 * 1000);

  return state;
}

/**
 * Create and start the OAuth HTTP server
 */
export function startOAuthServer(): http.Server {
  // Use the port from config or default to 3001
  const port = config.port || 3001;
  logger.info(`Using port ${port} for OAuth HTTP server`);
  logger.info(`Starting OAuth HTTP server on port ${port}...`);

  const server = http.createServer(async (req, res) => {
    const parsedUrl = url.parse(req.url || '', true);
    const authPath = getAuthPath();
    const callbackPath = getCallbackPath();

    // Handle the OAuth initiation endpoint
    if (parsedUrl.pathname === authPath) {
      try {
        // Create and store state
        const state = createAndStoreState();

        // Generate authorization URL
        const authUrl = generateAuthorizationUrl(state);

        // Redirect to Clio's authorization page
        res.writeHead(302, { Location: authUrl });
        res.end();
        return;
      } catch (error) {
        logger.error("Error initiating OAuth flow:", error);
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end("Error initiating authorization");
        return;
      }
    }

    // Handle the OAuth callback endpoint
    if (parsedUrl.pathname === callbackPath) {
      const params = parsedUrl.query;
      const code = params.code as string;
      const state = params.state as string;

      // Validate required parameters
      if (!code || !state) {
        logger.error("Missing required OAuth callback parameters");
        res.writeHead(400, { 'Content-Type': 'text/plain' });
        res.end("Missing required parameters");
        return;
      }

      // Validate state to prevent CSRF attacks
      if (!stateStore.has(state)) {
        logger.error("Invalid OAuth state parameter");
        res.writeHead(403, { 'Content-Type': 'text/plain' });
        res.end("Invalid state parameter");
        return;
      }

      // Remove used state
      stateStore.delete(state);

      try {
        // Exchange authorization code for tokens
        const tokens = await exchangeCodeForTokens(code);

        // Store tokens securely
        await secureTokenStorage.saveTokens(tokens);

        logger.info("Successfully authenticated with Clio");

        // Render success page
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(`
          <html>
            <body>
              <h1>Successfully authenticated with Clio</h1>
              <p>You can close this window and return to LegalContext.</p>
            </body>
          </html>
        `);
        return;
      } catch (error) {
        logger.error("Error handling OAuth callback:", error);
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end("Error completing authorization");
        return;
      }
    }

    // Handle home endpoint with link to start auth
    if (parsedUrl.pathname === "/" || parsedUrl.pathname === "") {
      // Print the authentication URL and configuration for debugging
      const debugInfo = `
        <h2>Debug Information:</h2>
        <p>Configuration:</p>
        <ul>
          <li>CLIO_CLIENT_ID: ${config.clioClientId}</li>
          <li>CLIO_REDIRECT_URI: ${config.clioRedirectUri}</li>
          <li>CLIO_API_REGION: ${config.clioApiRegion}</li>
          <li>PORT: ${config.port}</li>
        </ul>
        <p>Computed Paths:</p>
        <ul>
          <li>Auth Path: ${authPath}</li>
          <li>Callback Path: ${callbackPath}</li>
        </ul>
      `;

      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`
        <html>
          <body>
            <h1>LegalContext Authentication</h1>
            <p>Click below to authenticate with Clio:</p>
            <a href="${authPath}">Connect to Clio</a>
            ${debugInfo}
          </body>
        </html>
      `);
      return;
    }

    // Not found for all other routes
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end("Not Found");
  });

  server.listen(port);
  return server;
}