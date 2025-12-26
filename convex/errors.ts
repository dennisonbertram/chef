import { ConvexError } from "convex/values";

export const ERRORS = {
  UNAUTHORIZED: new ConvexError({ code: "NotAuthorized", message: "Unauthorized" }),
  CHAT_NOT_FOUND: new ConvexError({ code: "NotFound", message: "Chat not found" }),
  SESSION_NOT_FOUND: new ConvexError({ code: "NotFound", message: "Session not found" }),
  INVALID_INPUT: new ConvexError({ code: "InvalidInput", message: "Invalid input" }),
};
