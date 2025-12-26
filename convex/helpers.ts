import { MutationCtx, QueryCtx } from "./_generated/server";
import { ConvexError } from "convex/values";
import { getMemberByConvexMemberIdQuery } from "./sessions";
import { getChatByIdOrUrlIdEnsuringAccess } from "./messages";
import type { Id } from "./_generated/dataModel";

/**
 * Asserts that the current user is authenticated and has a valid member record.
 * Throws an error if the user is not authorized.
 * @returns The authenticated member document
 */
export async function assertCurrentMember(ctx: MutationCtx | QueryCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new ConvexError({ code: "NotAuthorized", message: "Unauthorized" });
  }

  const member = await getMemberByConvexMemberIdQuery(ctx, identity).first();
  if (!member) {
    throw new ConvexError({ code: "NotAuthorized", message: "Unauthorized" });
  }

  return member;
}

/**
 * Retrieves a chat by ID or URL ID, ensuring the session has access.
 * Throws an error if the chat is not found.
 * @returns The chat document
 */
export async function requireChat(ctx: QueryCtx, chatId: string, sessionId: Id<"sessions">) {
  const chat = await getChatByIdOrUrlIdEnsuringAccess(ctx, { id: chatId, sessionId });
  if (!chat) {
    throw new ConvexError({ code: "NotFound", message: "Chat not found" });
  }
  return chat;
}
