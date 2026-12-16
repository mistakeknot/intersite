/// <reference types="@clerk/astro/env" />
import { clerkMiddleware } from "@clerk/astro/server";
import type { MiddlewareHandler } from "astro";
import { adminResponse, isAdminPath, withAdminAccess } from "./lib/admin-access";

const withClerk = clerkMiddleware();

export const onRequest: MiddlewareHandler = (context, next) => {
  if (!isAdminPath(context.url.pathname)) return withClerk(context, next);
  return adminResponse(async () => {
    if (context.cache?.enabled) context.cache.set(false);
    return withClerk(context, () => withAdminAccess(context, next));
  });
};
