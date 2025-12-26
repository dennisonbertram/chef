import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { createChat, type TestConvex } from "./test.setup";
import { ConvexError } from "convex/values";
import { convexTest } from "convex-test";
import schema from "./schema";
import { modules } from "./test.setup";

describe("sessions security", () => {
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

  describe("session creation", () => {
    test("authenticated user can create session", async () => {
      const sessionId = await t.mutation(api.sessions.startSession, {});
      expect(sessionId).toBeDefined();
      expect(typeof sessionId).toBe("string");
    });

    test("unauthenticated user cannot create session", async () => {
      const test = convexTest(schema, modules);
      const tWithoutIdentity = test.withIdentity(null);
      await expect(tWithoutIdentity.mutation(api.sessions.startSession, {})).rejects.toThrow(ConvexError);
    });

    test("starting session multiple times returns same session", async () => {
      const sessionId1 = await t.mutation(api.sessions.startSession, {});
      const sessionId2 = await t.mutation(api.sessions.startSession, {});
      expect(sessionId1).toBe(sessionId2);
    });

    test("different users get different sessions", async () => {
      const test = convexTest(schema, modules);
      const t1 = test.withIdentity({ name: "User1", subject: "user1" });
      const t2 = test.withIdentity({ name: "User2", subject: "user2" });

      const sessionId1 = await t1.mutation(api.sessions.startSession, {});
      const sessionId2 = await t2.mutation(api.sessions.startSession, {});

      expect(sessionId1).not.toBe(sessionId2);
    });
  });

  describe("session validation", () => {
    test("valid session with authenticated user passes verification", async () => {
      const sessionId = await t.mutation(api.sessions.startSession, {});
      const isValid = await t.query(api.sessions.verifySession, { sessionId });
      expect(isValid).toBe(true);
    });

    test("invalid session ID fails verification", async () => {
      const isValid = await t.query(api.sessions.verifySession, {
        sessionId: "invalid-session-id",
      });
      expect(isValid).toBe(false);
    });

    test("non-existent session ID fails verification", async () => {
      // Generate a valid ID format but non-existent
      const isValid = await t.query(api.sessions.verifySession, {
        sessionId: "jd7abc123456789012345678",
      });
      expect(isValid).toBe(false);
    });

    test("session without memberId fails verification", async () => {
      // Create a session and then remove the memberId
      const sessionId = await t.mutation(api.sessions.startSession, {});

      // Manually remove the memberId
      await t.run(async (ctx) => {
        const normalizedId = ctx.db.normalizeId("sessions", sessionId);
        if (normalizedId) {
          await ctx.db.patch(normalizedId, { memberId: undefined });
        }
      });

      const isValid = await t.query(api.sessions.verifySession, { sessionId });
      expect(isValid).toBe(false);
    });

    test("session validates even without identity if sessionId is valid", async () => {
      // Create session with identity
      const sessionId = await t.mutation(api.sessions.startSession, {});

      // Verify without identity
      const test = convexTest(schema, modules);
      const tWithoutIdentity = test.withIdentity(null);
      const isValid = await tWithoutIdentity.query(api.sessions.verifySession, {
        sessionId,
      });
      expect(isValid).toBe(true);
    });

    test("session fails validation if identity does not match member", async () => {
      // User 1 creates session
      const test = convexTest(schema, modules);
      const t1 = test.withIdentity({ name: "User1", subject: "user1" });
      const sessionId = await t1.mutation(api.sessions.startSession, {});

      // User 2 tries to verify User 1's session with their identity
      const t2 = test.withIdentity({ name: "User2", subject: "user2" });
      await t2.mutation(api.sessions.startSession, {}); // Create User 2's member

      const isValid = await t2.query(api.sessions.verifySession, { sessionId });
      expect(isValid).toBe(false);
    });
  });

  describe("session and member access control", () => {
    test("user can only access their own session data", async () => {
      const test = convexTest(schema, modules);
      const t1 = test.withIdentity({ name: "User1", subject: "user1" });
      const t2 = test.withIdentity({ name: "User2", subject: "user2" });

      const { sessionId: session1 } = await createChat(t1);
      const { sessionId: session2 } = await createChat(t2);

      // Verify User 1 can access their chat
      const chats1 = await t1.query(api.messages.getAll, { sessionId: session1 });
      expect(chats1.length).toBe(1);

      // Verify User 2 can access their chat
      const chats2 = await t2.query(api.messages.getAll, { sessionId: session2 });
      expect(chats2.length).toBe(1);

      // Verify User 1 cannot see User 2's chats using User 2's session
      const chats1WithSession2 = await t1.query(api.messages.getAll, {
        sessionId: session2,
      });
      expect(chats1WithSession2.length).toBe(0);
    });

    test("session-based chat access is properly isolated", async () => {
      const test = convexTest(schema, modules);
      const t1 = test.withIdentity({ name: "User1", subject: "user1" });
      const t2 = test.withIdentity({ name: "User2", subject: "user2" });

      const { sessionId: session1, chatId: chat1 } = await createChat(t1);
      const { sessionId: session2, chatId: chat2 } = await createChat(t2);

      // User 1 should not be able to access User 2's chat even if they have the chatId
      await expect(
        t1.mutation(api.messages.setDescription, {
          sessionId: session1,
          id: chat2,
          description: "Hacking attempt",
        }),
      ).rejects.toThrow();

      // User 2 should not be able to access User 1's chat
      await expect(
        t2.mutation(api.messages.setDescription, {
          sessionId: session2,
          id: chat1,
          description: "Hacking attempt",
        }),
      ).rejects.toThrow();
    });
  });

  describe("member lookup security", () => {
    test("getting current member fails without identity", async () => {
      const test = convexTest(schema, modules);
      const tWithoutIdentity = test.withIdentity(null);
      await expect(
        tWithoutIdentity.run(async (ctx) => {
          const { getCurrentMember } = await import("./sessions");
          return getCurrentMember(ctx);
        }),
      ).rejects.toThrow(ConvexError);
    });

    test("getting current member succeeds with valid identity", async () => {
      await t.mutation(api.sessions.startSession, {});

      const member = await t.run(async (ctx) => {
        const { getCurrentMember } = await import("./sessions");
        return getCurrentMember(ctx);
      });

      expect(member).toBeDefined();
      expect(member._id).toBeDefined();
    });

    test("getting current member fails if member does not exist", async () => {
      // Use an identity that hasn't been registered
      const test = convexTest(schema, modules);
      const tNewUser = test.withIdentity({ name: "NewUser", subject: "newuser" });

      await expect(
        tNewUser.run(async (ctx) => {
          const { getCurrentMember } = await import("./sessions");
          return getCurrentMember(ctx);
        }),
      ).rejects.toThrow(ConvexError);
    });
  });

  describe("session persistence", () => {
    test("session persists across multiple operations", async () => {
      const sessionId = await t.mutation(api.sessions.startSession, {});

      // Perform multiple operations with the same session
      const { chatId } = await createChat(t);

      // Verify session is still valid
      const isValid = await t.query(api.sessions.verifySession, { sessionId });
      expect(isValid).toBe(true);

      // Verify chat was created under the session
      const chats = await t.query(api.messages.getAll, { sessionId });
      expect(chats.length).toBe(1);
      expect(chats[0].id).toBe(chatId);
    });
  });
});
