import {
  type ChatAgentProfile,
  ChatAgentProfilesSchema,
  DEFAULT_CHAT_AGENT_PROFILES,
  type DwResultAsync,
  parseJson,
  validateSchema,
} from "@darkwrite/common";
import log from "electron-log";
import { ok } from "neverthrow";
import { pathExists, readFileUtf8, writeFileUtf8 } from "@/lib/fs";

/** Stores the ACP agents the chat feature can launch in a JSON file next to
 * the user settings. Kept out of the user settings because those are sent to
 * the renderer as a whole, and profile env vars may hold credentials. */
export function AgentProfileService(filePath: string) {
  let profiles: ChatAgentProfile[] = DEFAULT_CHAT_AGENT_PROFILES;

  const read = (): DwResultAsync<void> =>
    readFileUtf8(filePath)
      .andThen((text) =>
        parseJson(text).mapErr(() => ({
          message: "Agent profiles file is not valid JSON.",
        })),
      )
      .andThen(validateSchema(ChatAgentProfilesSchema))
      .map((loaded) => {
        profiles = loaded;
      })
      .orElse((error) => {
        // Keep the user's file as it is so they can fix it.
        log.error("Using default chat agent profiles.", error.message);
        return ok();
      });

  /** Reads the profiles file, writing the defaults on first run so the user
   * has a file to edit. */
  const load = (): DwResultAsync<void> =>
    pathExists(filePath).andThen((exists) =>
      exists
        ? read()
        : writeFileUtf8(
            filePath,
            JSON.stringify(DEFAULT_CHAT_AGENT_PROFILES, null, 2),
          ).orElse((error) => {
            log.error("Could not write chat agent profiles.", error.message);
            return ok();
          }),
    );

  const getAll = () => profiles;

  const getById = (id: string) => profiles.find((p) => p.id === id);

  const saveAll = (next: ChatAgentProfile[]): DwResultAsync<void> =>
    validateSchema(ChatAgentProfilesSchema)(next)
      .asyncAndThen((valid) =>
        writeFileUtf8(filePath, JSON.stringify(valid, null, 2)).map(
          () => valid,
        ),
      )
      .map((valid) => {
        profiles = valid;
      });

  return { load, getAll, getById, saveAll };
}

export type IAgentProfileService = ReturnType<typeof AgentProfileService>;
