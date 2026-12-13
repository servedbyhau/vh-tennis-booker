import type { TFunction } from "i18next";
import { ApiError } from "./client";

/**
 * The codes an ApiError carries: the backend's Problem codes (court_booker.api.errors) and
 * the client's own `unreachable` and `http`. Each has a message in the language files.
 */
export const ERROR_CODES = [
  "not_found",
  "lock_held",
  "bad_request",
  "device",
  "app_not_ready",
  "schedule",
  "notification",
  "credentials",
  "phone_taken",
  "account_attached",
  "no_machine",
  "no_login",
  "account_locked",
  "no_room",
  "zalo_token",
  "zalo_no_message",
  "zalo_unlinked",
  "zalo",
  "discord_url",
  "discord_unlinked",
  "discord",
  "power",
  "time_sync_declined",
  "time_sync",
  "ticket_cancelled",
  "many_machines",
  "engine",
  "invalid_settings",
  "invalid_request",
  "unreachable",
  "http",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

/** Return the code of any error; one the UI does not know reads as a general `engine` error. */
export function errorCode(error: unknown): ErrorCode {
  if (error instanceof ApiError) {
    const known = ERROR_CODES.find((code) => code === error.code);
    if (known !== undefined) {
      return known;
    }
  }
  return "engine";
}

/** Return the message for an error in the current language, never a raw code. */
export function errorMessage(t: TFunction, error: unknown): string {
  return t(`errors.${errorCode(error)}`);
}
