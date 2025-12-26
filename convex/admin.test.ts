import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { type TestConvex } from "./test.setup";
import { ConvexError } from "convex/values";
import { convexTest } from "convex-test";
import schema from "./schema";
import { modules } from "./test.setup";

describe("admin security", () => {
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

  describe("admin status check", () => {
    test("non-admin user returns false for isCurrentUserAdmin", async () => {
      await t.mutation(api.sessions.startSession, {});

      const isAdmin = await t.query(api.admin.isCurrentUserAdmin, {});
      expect(isAdmin).toBe(false);
    });

    test("unauthenticated user returns false for isCurrentUserAdmin", async () => {
      const test = convexTest(schema, modules);
      const tWithoutIdentity = test.withIdentity(null);
      const isAdmin = await tWithoutIdentity.query(api.admin.isCurrentUserAdmin, {});
      expect(isAdmin).toBe(false);
    });

    test("user without member record returns false for isCurrentUserAdmin", async () => {
      // Use a new identity that hasn't created a session
      const test = convexTest(schema, modules);
      const tNewUser = test.withIdentity({ name: "NewUser", subject: "newuser" });
      const isAdmin = await tNewUser.query(api.admin.isCurrentUserAdmin, {});
      expect(isAdmin).toBe(false);
    });

    test("admin user with valid status returns true", async () => {
      await t.mutation(api.sessions.startSession, {});

      // Get the member ID
      const member = await t.run(async (ctx) => {
        const { getCurrentMember } = await import("./sessions");
        return getCurrentMember(ctx);
      });

      // Grant admin status
      await t.mutation(internal.admin.updateAdminStatus, {
        memberId: member._id,
        wasAdmin: true,
      });

      const isAdmin = await t.query(api.admin.isCurrentUserAdmin, {});
      expect(isAdmin).toBe(true);
    });

    test("user who lost admin status returns false", async () => {
      await t.mutation(api.sessions.startSession, {});

      const member = await t.run(async (ctx) => {
        const { getCurrentMember } = await import("./sessions");
        return getCurrentMember(ctx);
      });

      // Grant admin status
      await t.mutation(internal.admin.updateAdminStatus, {
        memberId: member._id,
        wasAdmin: true,
      });

      // Verify admin status
      expect(await t.query(api.admin.isCurrentUserAdmin, {})).toBe(true);

      // Revoke admin status
      await t.mutation(internal.admin.updateAdminStatus, {
        memberId: member._id,
        wasAdmin: false,
      });

      // Verify admin status is now false
      expect(await t.query(api.admin.isCurrentUserAdmin, {})).toBe(false);
    });
  });

  describe("admin access control", () => {
    test("assertIsConvexAdmin throws for non-admin user", async () => {
      await t.mutation(api.sessions.startSession, {});

      await expect(
        t.run(async (ctx) => {
          const { assertIsConvexAdmin } = await import("./admin");
          return assertIsConvexAdmin(ctx);
        }),
      ).rejects.toThrow(ConvexError);
    });

    test("assertIsConvexAdmin throws for unauthenticated user", async () => {
      const test = convexTest(schema, modules);
      const tWithoutIdentity = test.withIdentity(null);

      await expect(
        tWithoutIdentity.run(async (ctx) => {
          const { assertIsConvexAdmin } = await import("./admin");
          return assertIsConvexAdmin(ctx);
        }),
      ).rejects.toThrow(ConvexError);
    });

    test("assertIsConvexAdmin succeeds for admin user with fresh status", async () => {
      await t.mutation(api.sessions.startSession, {});

      const member = await t.run(async (ctx) => {
        const { getCurrentMember } = await import("./sessions");
        return getCurrentMember(ctx);
      });

      // Grant admin status
      await t.mutation(internal.admin.updateAdminStatus, {
        memberId: member._id,
        wasAdmin: true,
      });

      const result = await t.run(async (ctx) => {
        const { assertIsConvexAdmin } = await import("./admin");
        return assertIsConvexAdmin(ctx);
      });

      expect(result).toBeDefined();
      expect(result.member).toBeDefined();
      expect(result.adminStatus).toBeDefined();
    });

    test("assertIsConvexAdmin throws when wasAdmin is false", async () => {
      await t.mutation(api.sessions.startSession, {});

      const member = await t.run(async (ctx) => {
        const { getCurrentMember } = await import("./sessions");
        return getCurrentMember(ctx);
      });

      // Set admin status to false
      await t.mutation(internal.admin.updateAdminStatus, {
        memberId: member._id,
        wasAdmin: false,
      });

      await expect(
        t.run(async (ctx) => {
          const { assertIsConvexAdmin } = await import("./admin");
          return assertIsConvexAdmin(ctx);
        }),
      ).rejects.toThrow("Not a Convex admin");
    });

    test("assertIsConvexAdmin throws when admin status is stale", async () => {
      await t.mutation(api.sessions.startSession, {});

      const member = await t.run(async (ctx) => {
        const { getCurrentMember } = await import("./sessions");
        return getCurrentMember(ctx);
      });

      // Create a stale admin status (7 days + 1 ms old)
      const staleTimestamp = Date.now() - 7 * 24 * 60 * 60 * 1000 - 1;
      await t.run(async (ctx) => {
        await ctx.db.insert("convexAdmins", {
          convexMemberId: member._id,
          wasAdmin: true,
          lastCheckedForAdminStatus: staleTimestamp,
        });
      });

      await expect(
        t.run(async (ctx) => {
          const { assertIsConvexAdmin } = await import("./admin");
          return assertIsConvexAdmin(ctx);
        }),
      ).rejects.toThrow("Need to refresh auth");
    });
  });

  describe("admin status updates", () => {
    test("updateAdminStatus creates new admin record", async () => {
      await t.mutation(api.sessions.startSession, {});

      const member = await t.run(async (ctx) => {
        const { getCurrentMember } = await import("./sessions");
        return getCurrentMember(ctx);
      });

      await t.mutation(internal.admin.updateAdminStatus, {
        memberId: member._id,
        wasAdmin: true,
      });

      const adminStatus = await t.run(async (ctx) => {
        return ctx.db
          .query("convexAdmins")
          .withIndex("byConvexMemberId", (q) => q.eq("convexMemberId", member._id))
          .unique();
      });

      expect(adminStatus).toBeDefined();
      expect(adminStatus?.wasAdmin).toBe(true);
      expect(adminStatus?.lastCheckedForAdminStatus).toBeGreaterThan(0);
    });

    test("updateAdminStatus updates existing admin record", async () => {
      await t.mutation(api.sessions.startSession, {});

      const member = await t.run(async (ctx) => {
        const { getCurrentMember } = await import("./sessions");
        return getCurrentMember(ctx);
      });

      // Create initial admin status
      await t.mutation(internal.admin.updateAdminStatus, {
        memberId: member._id,
        wasAdmin: true,
      });

      const initialStatus = await t.run(async (ctx) => {
        return ctx.db
          .query("convexAdmins")
          .withIndex("byConvexMemberId", (q) => q.eq("convexMemberId", member._id))
          .unique();
      });

      // Advance time
      vi.advanceTimersByTime(1000);

      // Update admin status
      await t.mutation(internal.admin.updateAdminStatus, {
        memberId: member._id,
        wasAdmin: false,
      });

      const updatedStatus = await t.run(async (ctx) => {
        return ctx.db
          .query("convexAdmins")
          .withIndex("byConvexMemberId", (q) => q.eq("convexMemberId", member._id))
          .unique();
      });

      expect(updatedStatus?._id).toBe(initialStatus?._id);
      expect(updatedStatus?.wasAdmin).toBe(false);
      expect(updatedStatus?.lastCheckedForAdminStatus).toBeGreaterThan(
        initialStatus?.lastCheckedForAdminStatus ?? 0,
      );
    });
  });

  describe("requestAdminCheck rate limiting", () => {
    test("requestAdminCheck throws without authentication", async () => {
      const test = convexTest(schema, modules);
      const tWithoutIdentity = test.withIdentity(null);

      await expect(
        tWithoutIdentity.mutation(api.admin.requestAdminCheck, {
          token: "test-token",
        }),
      ).rejects.toThrow(ConvexError);
    });

    test("requestAdminCheck enforces rate limiting", async () => {
      await t.mutation(api.sessions.startSession, {});

      const member = await t.run(async (ctx) => {
        const { getCurrentMember } = await import("./sessions");
        return getCurrentMember(ctx);
      });

      // Create an admin status that was checked recently
      const recentTimestamp = Date.now() - 30 * 60 * 1000; // 30 minutes ago
      await t.run(async (ctx) => {
        await ctx.db.insert("convexAdmins", {
          convexMemberId: member._id,
          wasAdmin: false,
          lastCheckedForAdminStatus: recentTimestamp,
        });
      });

      // Should throw due to rate limiting (needs to wait 60 minutes)
      await expect(
        t.mutation(api.admin.requestAdminCheck, {
          token: "test-token",
        }),
      ).rejects.toThrow(/wait.*minutes/);
    });

    test("requestAdminCheck allows check after rate limit expires", async () => {
      await t.mutation(api.sessions.startSession, {});

      const member = await t.run(async (ctx) => {
        const { getCurrentMember } = await import("./sessions");
        return getCurrentMember(ctx);
      });

      // Create an admin status that was checked over an hour ago
      const oldTimestamp = Date.now() - 61 * 60 * 1000; // 61 minutes ago
      await t.run(async (ctx) => {
        await ctx.db.insert("convexAdmins", {
          convexMemberId: member._id,
          wasAdmin: false,
          lastCheckedForAdminStatus: oldTimestamp,
        });
      });

      // Should succeed since rate limit has expired
      await expect(
        t.mutation(api.admin.requestAdminCheck, {
          token: "test-token",
        }),
      ).resolves.not.toThrow();
    });
  });

  describe("admin isolation", () => {
    test("admin status is isolated between users", async () => {
      // User 1 - admin
      const test = convexTest(schema, modules);
      const t1 = test.withIdentity({ name: "Admin", subject: "admin" });
      await t1.mutation(api.sessions.startSession, {});
      const admin = await t1.run(async (ctx) => {
        const { getCurrentMember } = await import("./sessions");
        return getCurrentMember(ctx);
      });
      await t1.mutation(internal.admin.updateAdminStatus, {
        memberId: admin._id,
        wasAdmin: true,
      });

      // User 2 - regular user
      const t2 = test.withIdentity({ name: "User", subject: "user" });
      await t2.mutation(api.sessions.startSession, {});

      // Verify admin status is isolated
      expect(await t1.query(api.admin.isCurrentUserAdmin, {})).toBe(true);
      expect(await t2.query(api.admin.isCurrentUserAdmin, {})).toBe(false);
    });
  });
});
