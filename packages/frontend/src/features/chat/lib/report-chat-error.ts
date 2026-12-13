import type { DwResultAsync } from "@darkwrite/common";
import notify from "@/features/notifications/notify";

/** Shows a failed chat action as an error toast. */
export const reportChatError = (result: DwResultAsync<unknown>) =>
  result.orTee((error) => notify.error(error.message));
