import { spawn } from "node:child_process";
import { Writable } from "node:stream";
import {
  type ContentBlock,
  type CreateElicitationRequest,
  type CreateElicitationResponse,
  client,
  type InitializeResponse,
  type McpServer,
  methods,
  ndJsonStream,
  PROTOCOL_VERSION,
  type RequestPermissionRequest,
  type RequestPermissionResponse,
  type SessionConfigOption,
  type SessionModeState,
  type SessionUpdate,
  type StopReason,
} from "@agentclientprotocol/sdk";
import {
  buildDwError,
  type ChatAgentProfile,
  type DwResultAsync,
} from "@darkwrite/common";
import { ResultAsync } from "neverthrow";
import log from "@/lib/log";

/** Receives the traffic of one ACP session for as long as it is open. */
export interface AcpSessionListener {
  onUpdate: (update: SessionUpdate) => void;
  onPermission: (
    request: RequestPermissionRequest,
  ) => Promise<RequestPermissionResponse>;
  onElicitation: (
    request: CreateElicitationRequest,
  ) => Promise<CreateElicitationResponse>;
}

export interface AcpNewSession {
  sessionId: string;
  /** Whether the agent took the system prompt natively. When false the
   * caller has to put the instructions into the first prompt. */
  systemPromptApplied: boolean;
  configOptions: SessionConfigOption[];
  modes: SessionModeState | null;
}

/** Token counts some agents add to the prompt response. */
export interface AcpPromptUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  thoughtTokens?: number;
  cachedReadTokens?: number;
}

export interface AcpPromptResult {
  stopReason: StopReason;
  usage: AcpPromptUsage | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const numberOr = (value: unknown) =>
  typeof value === "number" ? value : undefined;

/** Reads the `usage` field that agents add outside the stable schema. */
function usageOf(response: unknown): AcpPromptUsage | null {
  if (!isRecord(response) || !isRecord(response.usage)) return null;
  const usage = response.usage;
  return {
    inputTokens: numberOr(usage.inputTokens),
    outputTokens: numberOr(usage.outputTokens),
    totalTokens: numberOr(usage.totalTokens),
    thoughtTokens: numberOr(usage.thoughtTokens),
    cachedReadTokens: numberOr(usage.cachedReadTokens),
  };
}

/** The session an elicitation belongs to, when it is session scoped. */
const elicitationSessionId = (request: CreateElicitationRequest) =>
  "sessionId" in request && typeof request.sessionId === "string"
    ? request.sessionId
    : undefined;

const STDERR_TAIL_LINES = 20;

/** Exposes a child's stdout as a web stream of bytes for the ACP SDK. */
function bytesOf(readable: NodeJS.ReadableStream): ReadableStream<Uint8Array> {
  // The SDK cancels the stream when the connection closes, and the child's
  // stdout still ends after that. Touching a closed controller throws, and
  // nothing catches it, which takes the whole process down.
  let open = true;
  return new ReadableStream<Uint8Array>({
    start(controller) {
      readable.on("data", (chunk: Buffer) => {
        if (open) controller.enqueue(new Uint8Array(chunk));
      });
      readable.on("end", () => {
        if (!open) return;
        open = false;
        controller.close();
      });
      readable.on("error", (error) => {
        if (!open) return;
        open = false;
        controller.error(error);
      });
    },
    cancel() {
      open = false;
    },
  });
}

const CANCELLED: RequestPermissionResponse = {
  outcome: { outcome: "cancelled" },
};

const ELICITATION_CANCELLED: CreateElicitationResponse = { action: "cancel" };

const toDwError = (message: string) => (cause: unknown) =>
  buildDwError(message, cause instanceof Error ? cause.message : String(cause));

/** One running ACP agent process. Every chat thread that uses the profile
 * gets its own session on this connection. */
export function AcpAgentConnection(
  profile: ChatAgentProfile,
  options: {
    clientVersion: string;
    /** MCP servers every session gets, such as the notes tools. */
    mcpServers: McpServer[];
    onExit: () => void;
  },
) {
  const child = spawn(profile.command, profile.args, {
    env: { ...process.env, ...profile.env },
    stdio: ["pipe", "pipe", "pipe"],
    shell: process.platform === "win32",
  });

  const listeners = new Map<string, AcpSessionListener>();
  const stderrTail: string[] = [];
  let exited = false;

  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (data: string) => {
    for (const line of data.split("\n")) {
      if (!line.trim()) continue;
      stderrTail.push(line);
      if (stderrTail.length > STDERR_TAIL_LINES) stderrTail.shift();
    }
  });

  const exitInfo = () =>
    [`Agent "${profile.name}" exited.`, ...stderrTail.slice(-5)].join("\n");

  const stream = ndJsonStream(
    Writable.toWeb(child.stdin),
    bytesOf(child.stdout),
  );

  const connection = client({ name: "darkwrite" })
    .onNotification(methods.client.session.update, ({ params }) => {
      listeners.get(params.sessionId)?.onUpdate(params.update);
    })
    .onRequest(methods.client.session.requestPermission, ({ params }) => {
      const listener = listeners.get(params.sessionId);
      return listener ? listener.onPermission(params) : CANCELLED;
    })
    .onRequest(methods.client.elicitation.create, ({ params }) => {
      const sessionId = elicitationSessionId(params);
      const listener = sessionId ? listeners.get(sessionId) : undefined;
      return listener ? listener.onElicitation(params) : ELICITATION_CANCELLED;
    })
    .connect(stream);

  const exitPromise = new Promise<never>((_, reject) => {
    const fail = (reason: string) => {
      if (exited) return;
      exited = true;
      log.warn(reason);
      connection.close();
      options.onExit();
      reject(new Error(reason));
    };
    child.on("error", (error) =>
      fail(`Could not start agent "${profile.name}": ${error.message}`),
    );
    child.on("exit", () => fail(exitInfo()));
  });
  // Rejections are observed through `race`; keep Node from flagging this one.
  exitPromise.catch(() => {});

  /** Rejects the request as soon as the process dies, so a crashed agent
   * never leaves a turn hanging. */
  const race = <T>(promise: Promise<T>) => Promise.race([promise, exitPromise]);

  const initialized: Promise<InitializeResponse> = race(
    connection.agent.request(methods.agent.initialize, {
      protocolVersion: PROTOCOL_VERSION,
      // Without form elicitation, agents like OpenCode wait forever when
      // their question tool runs.
      clientCapabilities: { elicitation: { form: {} } },
      clientInfo: { name: "darkwrite", version: options.clientVersion },
    }),
  );

  const initialize = (): DwResultAsync<InitializeResponse> =>
    ResultAsync.fromPromise(
      initialized,
      toDwError(`Could not connect to agent "${profile.name}".`),
    );

  const newSession = (
    cwd: string,
    systemPrompt: string | null,
  ): DwResultAsync<AcpNewSession> =>
    initialize().andThen((init) => {
      const supportsSystemPrompt =
        init.agentCapabilities?.sessionCapabilities?.systemPrompt != null;
      const useSystemPrompt = supportsSystemPrompt && !!systemPrompt;
      // agents only take HTTP MCP servers when they say they can
      const mcp = init.agentCapabilities?.mcpCapabilities;
      const mcpServers = options.mcpServers.filter((server) =>
        "type" in server
          ? (server.type === "http" && !!mcp?.http) ||
            (server.type === "sse" && !!mcp?.sse)
          : true,
      );
      if (mcpServers.length < options.mcpServers.length)
        log.warn(
          `Agent "${profile.name}" can't use HTTP MCP servers; its chats can't reach notes.`,
        );
      return ResultAsync.fromPromise(
        race(
          connection.agent.request(methods.agent.session.new, {
            cwd,
            mcpServers,
            ...(useSystemPrompt && systemPrompt
              ? {
                  systemPrompt: {
                    mode: "append",
                    content: [{ type: "text", text: systemPrompt }],
                  },
                }
              : {}),
          }),
        ),
        toDwError(`Agent "${profile.name}" could not start a session.`),
      ).map(
        ({ sessionId, configOptions, modes }): AcpNewSession => ({
          sessionId,
          systemPromptApplied: useSystemPrompt,
          configOptions: configOptions ?? [],
          modes: modes ?? null,
        }),
      );
    });

  const setConfigOption = (
    sessionId: string,
    configId: string,
    value: string | boolean,
  ): DwResultAsync<SessionConfigOption[]> =>
    ResultAsync.fromPromise(
      race(
        connection.agent.request(
          methods.agent.session.setConfigOption,
          typeof value === "boolean"
            ? { sessionId, configId, type: "boolean", value }
            : { sessionId, configId, value },
        ),
      ),
      toDwError(`Agent "${profile.name}" could not change the setting.`),
    ).map(({ configOptions }) => configOptions);

  /** Ends a session on agents that support it. Others drop it on exit. */
  const closeSession = (sessionId: string) => {
    listeners.delete(sessionId);
    initialized
      .then((init) => {
        if (exited || !init.agentCapabilities?.sessionCapabilities?.close)
          return;
        return connection.agent.request(methods.agent.session.close, {
          sessionId,
        });
      })
      .catch((error) => log.warn("Could not close ACP session", error));
  };

  const prompt = (
    sessionId: string,
    blocks: ContentBlock[],
  ): DwResultAsync<AcpPromptResult> =>
    ResultAsync.fromPromise(
      race(
        connection.agent.request(methods.agent.session.prompt, {
          sessionId,
          prompt: blocks,
        }),
      ),
      toDwError(`Agent "${profile.name}" failed to answer.`),
    ).map((response) => ({
      stopReason: response.stopReason,
      usage: usageOf(response),
    }));

  const cancel = (sessionId: string) => {
    if (exited) return;
    connection.agent
      .notify(methods.agent.session.cancel, { sessionId })
      .catch((error) => log.warn("Could not cancel ACP session", error));
  };

  const attach = (sessionId: string, listener: AcpSessionListener) => {
    listeners.set(sessionId, listener);
    return () => {
      if (listeners.get(sessionId) === listener) listeners.delete(sessionId);
    };
  };

  const dispose = () => {
    connection.close();
    if (!exited) child.kill();
  };

  return {
    profileId: profile.id,
    profileName: profile.name,
    isAlive: () => !exited,
    initialize,
    newSession,
    setConfigOption,
    closeSession,
    prompt,
    cancel,
    attach,
    dispose,
  };
}

export type IAcpAgentConnection = ReturnType<typeof AcpAgentConnection>;
