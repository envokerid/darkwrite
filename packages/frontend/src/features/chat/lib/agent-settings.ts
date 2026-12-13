import type {
  ChatAgentCatalogEntry,
  ChatAgentCommand,
  ChatAgentConfig,
  ChatConfigOption,
  ChatSessionState,
} from "@darkwrite/common";

/** The options with the given values as current values. Values an option
 * does not offer are ignored, as the main process does when it applies a
 * group's settings to a session. */
function withValues(
  options: ChatConfigOption[],
  values: ChatAgentConfig,
): ChatConfigOption[] {
  return options.map((option) => {
    const value = values[option.id];
    if (option.type === "boolean")
      return typeof value === "boolean"
        ? { ...option, currentValue: value }
        : option;
    return typeof value === "string" &&
      option.options.some((o) => o.value === value)
      ? { ...option, currentValue: value }
      : option;
  });
}

const valuesOf = (options: ChatConfigOption[]): ChatAgentConfig =>
  Object.fromEntries(options.map((o) => [o.id, o.currentValue]));

/** What the composer offers for a thread: the settings and slash commands
 * of the group's agent. They come from the catalog read at app start, so
 * they never wait for an agent. The current values are the session's when
 * the thread has one with that agent, otherwise the group's saved ones.
 * Undefined while the catalog has no entry for the agent yet. */
export function agentOfferOf(params: {
  session: ChatSessionState | undefined;
  agentName: string | undefined;
  entry: ChatAgentCatalogEntry | undefined;
  saved: ChatAgentConfig | null;
}): { settings: ChatConfigOption[]; commands: ChatAgentCommand[] } | undefined {
  const { session, agentName, entry, saved } = params;
  if (!entry) return undefined;
  const live = session && session.agentName === agentName ? session : undefined;
  return {
    settings: withValues(
      entry.configOptions,
      live ? valuesOf(live.configOptions) : (saved ?? {}),
    ),
    commands: live?.commands.length ? live.commands : entry.commands,
  };
}
