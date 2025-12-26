import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { type TestConvex } from "./test.setup";
import { ConvexError } from "convex/values";
import { convexTest } from "convex-test";
import schema from "./schema";
import { modules } from "./test.setup";

describe("apiKeys security", () => {
  let t: TestConvex;
  beforeEach(async () => {
    vi.useFakeTimers();
    const test = convexTest(schema, modules);
    t = test.withIdentity({ name: "Emma" });
  });

  afterEach(async () => {
    await t.finishAllScheduledFunctions(() => vi.runAllTimers());
    vi.useRealTimers();
  });

  describe("unauthorized access", () => {
    test("apiKeyForCurrentMember returns null when no identity", async () => {
      const test = convexTest(schema, modules);
      const tWithoutIdentity = test.withIdentity(null);
      const result = await tWithoutIdentity.query(api.apiKeys.apiKeyForCurrentMember, {});
      expect(result).toBeNull();
    });

    test("setApiKeyForCurrentMember throws error when no identity", async () => {
      const test = convexTest(schema, modules);
      const tWithoutIdentity = test.withIdentity(null);
      await expect(
        tWithoutIdentity.mutation(api.apiKeys.setApiKeyForCurrentMember, {
          apiKey: { preference: "always", value: "sk-ant-test123" },
        }),
      ).rejects.toThrow(ConvexError);
    });

    test("deleteApiKeyForCurrentMember throws error when no identity", async () => {
      const test = convexTest(schema, modules);
      const tWithoutIdentity = test.withIdentity(null);
      await expect(tWithoutIdentity.mutation(api.apiKeys.deleteApiKeyForCurrentMember, {})).rejects.toThrow(
        ConvexError,
      );
    });

    test("validateAnthropicApiKey throws error when no identity", async () => {
      const test = convexTest(schema, modules);
      const tWithoutIdentity = test.withIdentity(null);
      await expect(
        tWithoutIdentity.action(api.apiKeys.validateAnthropicApiKey, {
          apiKey: "sk-ant-test123",
        }),
      ).rejects.toThrow(ConvexError);
    });

    test("validateOpenaiApiKey throws error when no identity", async () => {
      const test = convexTest(schema, modules);
      const tWithoutIdentity = test.withIdentity(null);
      await expect(
        tWithoutIdentity.action(api.apiKeys.validateOpenaiApiKey, {
          apiKey: "sk-test123",
        }),
      ).rejects.toThrow(ConvexError);
    });

    test("validateGoogleApiKey throws error when no identity", async () => {
      const test = convexTest(schema, modules);
      const tWithoutIdentity = test.withIdentity(null);
      await expect(
        tWithoutIdentity.action(api.apiKeys.validateGoogleApiKey, {
          apiKey: "test-key",
        }),
      ).rejects.toThrow(ConvexError);
    });

    test("validateXaiApiKey throws error when no identity", async () => {
      const test = convexTest(schema, modules);
      const tWithoutIdentity = test.withIdentity(null);
      await expect(
        tWithoutIdentity.action(api.apiKeys.validateXaiApiKey, {
          apiKey: "test-key",
        }),
      ).rejects.toThrow(ConvexError);
    });
  });

  describe("authenticated user operations", () => {
    test("setting API key for authenticated user succeeds", async () => {
      await t.mutation(api.sessions.startSession, {});

      const apiKey = {
        preference: "always" as const,
        value: "sk-ant-test123",
        openai: "sk-openai-test123",
        google: "google-test123",
        xai: "xai-test123",
      };

      await t.mutation(api.apiKeys.setApiKeyForCurrentMember, { apiKey });

      const retrievedApiKey = await t.query(api.apiKeys.apiKeyForCurrentMember, {});
      expect(retrievedApiKey).toEqual(apiKey);
    });

    test("updating existing API key succeeds", async () => {
      await t.mutation(api.sessions.startSession, {});

      const initialApiKey = {
        preference: "always" as const,
        value: "sk-ant-initial",
      };
      await t.mutation(api.apiKeys.setApiKeyForCurrentMember, {
        apiKey: initialApiKey,
      });

      const updatedApiKey = {
        preference: "quotaExhausted" as const,
        value: "sk-ant-updated",
        openai: "sk-openai-new",
      };
      await t.mutation(api.apiKeys.setApiKeyForCurrentMember, {
        apiKey: updatedApiKey,
      });

      const retrievedApiKey = await t.query(api.apiKeys.apiKeyForCurrentMember, {});
      expect(retrievedApiKey).toEqual(updatedApiKey);
    });

    test("deleting entire API key succeeds", async () => {
      await t.mutation(api.sessions.startSession, {});

      const apiKey = {
        preference: "always" as const,
        value: "sk-ant-test123",
        openai: "sk-openai-test123",
      };
      await t.mutation(api.apiKeys.setApiKeyForCurrentMember, { apiKey });

      await t.mutation(api.apiKeys.deleteApiKeyForCurrentMember, {});

      const retrievedApiKey = await t.query(api.apiKeys.apiKeyForCurrentMember, {});
      expect(retrievedApiKey).toBeUndefined();
    });
  });

  describe("deleting provider-specific API keys", () => {
    test("deleting Anthropic API key removes only value field", async () => {
      await t.mutation(api.sessions.startSession, {});

      const apiKey = {
        preference: "always" as const,
        value: "sk-ant-test123",
        openai: "sk-openai-test123",
        google: "google-test123",
      };
      await t.mutation(api.apiKeys.setApiKeyForCurrentMember, { apiKey });

      await t.mutation(api.apiKeys.deleteAnthropicApiKeyForCurrentMember, {});

      const retrievedApiKey = await t.query(api.apiKeys.apiKeyForCurrentMember, {});
      expect(retrievedApiKey).toEqual({
        preference: "always",
        value: undefined,
        openai: "sk-openai-test123",
        google: "google-test123",
      });
    });

    test("deleting OpenAI API key removes only openai field", async () => {
      await t.mutation(api.sessions.startSession, {});

      const apiKey = {
        preference: "always" as const,
        value: "sk-ant-test123",
        openai: "sk-openai-test123",
        google: "google-test123",
      };
      await t.mutation(api.apiKeys.setApiKeyForCurrentMember, { apiKey });

      await t.mutation(api.apiKeys.deleteOpenaiApiKeyForCurrentMember, {});

      const retrievedApiKey = await t.query(api.apiKeys.apiKeyForCurrentMember, {});
      expect(retrievedApiKey).toEqual({
        preference: "always",
        value: "sk-ant-test123",
        openai: undefined,
        google: "google-test123",
      });
    });

    test("deleting Google API key removes only google field", async () => {
      await t.mutation(api.sessions.startSession, {});

      const apiKey = {
        preference: "always" as const,
        value: "sk-ant-test123",
        openai: "sk-openai-test123",
        google: "google-test123",
      };
      await t.mutation(api.apiKeys.setApiKeyForCurrentMember, { apiKey });

      await t.mutation(api.apiKeys.deleteGoogleApiKeyForCurrentMember, {});

      const retrievedApiKey = await t.query(api.apiKeys.apiKeyForCurrentMember, {});
      expect(retrievedApiKey).toEqual({
        preference: "always",
        value: "sk-ant-test123",
        openai: "sk-openai-test123",
        google: undefined,
      });
    });

    test("deleting xAI API key removes only xai field", async () => {
      await t.mutation(api.sessions.startSession, {});

      const apiKey = {
        preference: "always" as const,
        value: "sk-ant-test123",
        xai: "xai-test123",
      };
      await t.mutation(api.apiKeys.setApiKeyForCurrentMember, { apiKey });

      await t.mutation(api.apiKeys.deleteXaiApiKeyForCurrentMember, {});

      const retrievedApiKey = await t.query(api.apiKeys.apiKeyForCurrentMember, {});
      expect(retrievedApiKey).toEqual({
        preference: "always",
        value: "sk-ant-test123",
        xai: undefined,
      });
    });

    test("deleting provider key when apiKey is undefined does nothing", async () => {
      await t.mutation(api.sessions.startSession, {});

      await t.mutation(api.apiKeys.deleteAnthropicApiKeyForCurrentMember, {});

      const retrievedApiKey = await t.query(api.apiKeys.apiKeyForCurrentMember, {});
      expect(retrievedApiKey).toBeUndefined();
    });

    test("deleting provider key when specific field does not exist succeeds", async () => {
      await t.mutation(api.sessions.startSession, {});

      const apiKey = {
        preference: "always" as const,
        value: "sk-ant-test123",
      };
      await t.mutation(api.apiKeys.setApiKeyForCurrentMember, { apiKey });

      await t.mutation(api.apiKeys.deleteOpenaiApiKeyForCurrentMember, {});

      const retrievedApiKey = await t.query(api.apiKeys.apiKeyForCurrentMember, {});
      expect(retrievedApiKey).toEqual({
        preference: "always",
        value: "sk-ant-test123",
        openai: undefined,
      });
    });
  });

  describe("API key isolation between users", () => {
    test("different users have isolated API keys", async () => {
      // User 1
      const test = convexTest(schema, modules);
      const t1 = test.withIdentity({ name: "User1", subject: "user1" });
      await t1.mutation(api.sessions.startSession, {});
      await t1.mutation(api.apiKeys.setApiKeyForCurrentMember, {
        apiKey: { preference: "always", value: "sk-ant-user1-key" },
      });

      // User 2
      const t2 = test.withIdentity({ name: "User2", subject: "user2" });
      await t2.mutation(api.sessions.startSession, {});
      await t2.mutation(api.apiKeys.setApiKeyForCurrentMember, {
        apiKey: { preference: "always", value: "sk-ant-user2-key" },
      });

      // Verify isolation
      const user1Key = await t1.query(api.apiKeys.apiKeyForCurrentMember, {});
      const user2Key = await t2.query(api.apiKeys.apiKeyForCurrentMember, {});

      expect(user1Key).toEqual({ preference: "always", value: "sk-ant-user1-key" });
      expect(user2Key).toEqual({ preference: "always", value: "sk-ant-user2-key" });
    });

    test("deleting one user's API key does not affect another user", async () => {
      // User 1
      const test = convexTest(schema, modules);
      const t1 = test.withIdentity({ name: "User1", subject: "user1" });
      await t1.mutation(api.sessions.startSession, {});
      await t1.mutation(api.apiKeys.setApiKeyForCurrentMember, {
        apiKey: { preference: "always", value: "sk-ant-user1-key" },
      });

      // User 2
      const t2 = test.withIdentity({ name: "User2", subject: "user2" });
      await t2.mutation(api.sessions.startSession, {});
      await t2.mutation(api.apiKeys.setApiKeyForCurrentMember, {
        apiKey: { preference: "always", value: "sk-ant-user2-key" },
      });

      // User 1 deletes their key
      await t1.mutation(api.apiKeys.deleteApiKeyForCurrentMember, {});

      // Verify User 1's key is deleted
      const user1Key = await t1.query(api.apiKeys.apiKeyForCurrentMember, {});
      expect(user1Key).toBeUndefined();

      // Verify User 2's key is unchanged
      const user2Key = await t2.query(api.apiKeys.apiKeyForCurrentMember, {});
      expect(user2Key).toEqual({ preference: "always", value: "sk-ant-user2-key" });
    });
  });
});
