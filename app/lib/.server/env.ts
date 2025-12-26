// TODO this was cool, do something to type our environment variables
export function getEnv(name: string): string | undefined {
  return globalThis.process.env[name];
}

/**
 * Get a required environment variable. Throws an error if the variable is not set.
 * @param name - The name of the environment variable
 * @returns The value of the environment variable
 * @throws Error if the environment variable is not set or is empty
 */
export function getRequiredEnv(name: string): string {
  const value = globalThis.process.env[name];
  if (!value) {
    throw new Error(`Required environment variable ${name} is not set`);
  }
  return value;
}

/**
 * Validates that all required environment variables are set at startup.
 * Call this function early in your application initialization.
 * @throws Error if any required environment variable is missing
 */
export function validateRequiredEnv(): void {
  const requiredVars = [
    // Public variables (VITE_* are exposed to client)
    'VITE_CONVEX_URL',
    'VITE_WORKOS_CLIENT_ID',
    'VITE_WORKOS_REDIRECT_URI',
    'VITE_WORKOS_API_HOSTNAME',

    // Server-only variables
    'WORKOS_API_KEY',
    'WORKOS_CLIENT_SECRET',
  ];

  const missingVars: string[] = [];

  for (const varName of requiredVars) {
    const value = globalThis.process.env[varName];
    if (!value) {
      missingVars.push(varName);
    }
  }

  if (missingVars.length > 0) {
    throw new Error(
      `Missing required environment variables:\n  - ${missingVars.join('\n  - ')}\n\nPlease check your .env file and ensure all required variables are set.`
    );
  }
}
