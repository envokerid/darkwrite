import { randomUUID } from "node:crypto";
import { join } from "node:path";
import type {
  ContentBlock,
  CreateElicitationRequest,
  CreateElicitationResponse,
  McpServer,
  RequestPermissionRequest,
  RequestPermissionResponse,
  SessionUpdate,
} from "@agentclientprotocol/sdk";
import {
  type ChatAgentCatalog,
  type ChatAgentCatalogEntry,
  type ChatAgentConfig,
  type ChatAgentProfile,
  type ChatAnswerValue,
  type ChatConfigValue,
  type ChatHistoryEntry,
  type ChatMessageMetadata,
  type ChatQuestionData,
  type ChatSessionState,
  type ChatStreamEvent,
  type ChatStreamStartRequest,
  type DarkwriteChatChunk,
  type DwResultAsync,
  dwErrAsync,
} from "@darkwrite/common";
import { okAsync, ResultAsync } from "neverthrow";
import { ensureDir } from "@/lib/fs";
import log from "@/lib/log";
import {
  AcpAgentConnection,
  type AcpPromptUsage,
  type IAcpAgentConnection,
} from "./acp/acp-agent-connection";
import { AcpChunkMapper, type IAcpChunkMapper } from "./acp/acp-chunk-mapper";
import { contentOf, questionsOf } from "./acp/elicitation-form";
import type { IAgentProfileService } from "./agent-profile.service";
import type { IChatService } from "./chat.service";
import { saveAttachments } from "./chat-attachments";
import {
  commandsOf,
  configChangesOf,
  configOptionsOf,
  configValuesOf,
  promptBlocksOf,
  transcriptOf,
} from "./chat-prompt";

type PendingPermission = {
  toolCallId: string;
  allowOptionIds: Set<string>;
  resolve: (response: RequestPermissionResponse) => void;
};

type PendingQuestion = {
  data: ChatQuestionData;
  resolve: (response: CreateElicitationResponse) => void;
};

/** One prompt turn that streams to a renderer. */
type Turn = {
  streamId: string;
  mapper: IAcpChunkMapper;
  permissions: Map<string, PendingPermission>;
  questions: Map<string, PendingQuestion>;
  emit: (chunks: DarkwriteChatChunk[]) => void;
};

/** The ACP session behind a thread. It lives until the app quits, the agent
 * exits, or the thread's conversation no longer matches what the agent saw. */
type Session = {
  threadId: string;
  /** The folder the agent works in. */
  cwd: string;
  profileId: string;
  systemPrompt: string | null;
  systemPromptApplied: boolean;
  connection: IAcpAgentConnection;
  sessionId: string;
  /** Ids of the messages the agent has seen, oldest first. */
  seen: string[];
  state: ChatSessionState;
  turn: Turn | null;
  detach: () => void;
};

const sameIds = (a: string[], b: string[]) =>
  a.length === b.length && a.every((id, i) => id === b[i]);

const tokensOf = (usage: AcpPromptUsage | null) =>
  usage
    ? {
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        totalTokens: usage.totalTokens,
        reasoningTokens: usage.thoughtTokens,
        cachedInputTokens: usage.cachedReadTokens,
      }
    : undefined;

/** Runs chat turns against ACP agents and streams them to the renderer.
 * Keeps one agent process per profile and one ACP session per thread. Every
 * change to a session's settings, commands or context usage is pushed to the
 * renderer through `broadcast`, and every change to the agents' catalog of
 * settings through `broadcastCatalog`. */
export function ChatStreamService(deps: {
  chatService: IChatService;
  agentProfiles: IAgentProfileService;
  /** Root folder for the per-thread folders agents work in. */
  workspacesDir: string;
  clientVersion: string;
  /** MCP servers every agent session gets. */
  mcpServers: McpServer[];
  broadcast: (state: ChatSessionState) => void;
  broadcastCatalog: (catalog: ChatAgentCatalog) => void;
}) {
  const connections = new Map<string, IAcpAgentConnection>();
  let catalog: ChatAgentCatalog = {};
  const sessions = new Map<string, Session>();
  const opening = new Map<string, DwResultAsync<Session>>();
  const streams = new Map<string, Session>();

  const push = (session: Session) => deps.broadcast(session.state);

  const closeSession = (session: Session) => {
    session.detach();
    session.connection.closeSession(session.sessionId);
    if (sessions.get(session.threadId) === session)
      sessions.delete(session.threadId);
  };

  /** Starts an agent process. When it exits, the sessions on it close and
   * it stops being the profile's connection. */
  const spawnConnection = (profile: ChatAgentProfile) => {
    const connection = AcpAgentConnection(profile, {
      clientVersion: deps.clientVersion,
      mcpServers: deps.mcpServers,
      onExit: () => {
        if (connections.get(profile.id) === connection)
          connections.delete(profile.id);
        for (const session of [...sessions.values()])
          if (session.connection === connection) closeSession(session);
      },
    });
    return connection;
  };

  const connectionFor = (profileId: string) => {
    const existing = connections.get(profileId);
    if (existing?.isAlive()) return okAsync(existing);
    const profile = deps.agentProfiles.getById(profileId);
    if (!profile) return dwErrAsync<IAcpAgentConnection>("Unknown agent.");
    const connection = spawnConnection(profile);
    connections.set(profileId, connection);
    return okAsync(connection);
  };

  // --- Agent catalog -------------------------------------------------------

  /** How long a throwaway session waits for the agent's slash commands,
   * which arrive as a notification after the session opens. */
  const COMMANDS_WAIT_MS = 3000;

  /** Opens a throwaway session to read what the agent offers, then closes
   * it. */
  const probe = (
    connection: IAcpAgentConnection,
    cwd: string,
  ): DwResultAsync<ChatAgentCatalogEntry> =>
    connection.newSession(cwd, null).andThen((created) => {
      const entry: ChatAgentCatalogEntry = {
        configOptions: configOptionsOf(created.configOptions),
        commands: [],
      };
      const done = new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, COMMANDS_WAIT_MS);
        connection.attach(created.sessionId, {
          onUpdate: (update) => {
            if (update.sessionUpdate === "config_option_update")
              entry.configOptions = configOptionsOf(update.configOptions);
            if (update.sessionUpdate !== "available_commands_update") return;
            entry.commands = commandsOf(update.availableCommands);
            clearTimeout(timer);
            resolve();
          },
          onPermission: () =>
            Promise.resolve({ outcome: { outcome: "cancelled" } }),
          onElicitation: () => Promise.resolve({ action: "cancel" }),
        });
      });
      return ResultAsync.fromSafePromise(done).map(() => {
        connection.closeSession(created.sessionId);
        return entry;
      });
    });

  /** Asks one agent, keeping a failure in the catalog so the composer can
   * stop waiting for it. */
  const entryOf = (
    profile: ChatAgentProfile,
    connection: DwResultAsync<IAcpAgentConnection>,
    cwd: string,
  ) =>
    connection
      .andThen((c) => probe(c, cwd))
      .orElse((error) => {
        log.warn(`Could not read what "${profile.name}" offers`, error);
        return okAsync<ChatAgentCatalogEntry>({
          configOptions: [],
          commands: [],
          error: error.message,
        });
      })
      .map((entry) => {
        catalog = { ...catalog, [profile.id]: entry };
        deps.broadcastCatalog(catalog);
      });

  const catalogDir = join(deps.workspacesDir, ".catalog");

  const prepare = () =>
    deps.agentProfiles
      .load()
      .andThen(() => ensureDir(catalogDir))
      .map(() => {
        // Drop agents the user removed from the profiles file.
        const ids = new Set(deps.agentProfiles.getAll().map((p) => p.id));
        catalog = Object.fromEntries(
          Object.entries(catalog).filter(([id]) => ids.has(id)),
        );
        return deps.agentProfiles.getAll();
      });

  /** Called once when the app starts. Starts every agent and reads what it
   * offers. The agent processes stay running for the threads that need
   * them later, but no thread gets a session until its first message. */
  const warmUp = () => {
    prepare()
      .andThen((profiles) =>
        ResultAsync.combine(
          profiles.map((profile) =>
            entryOf(profile, connectionFor(profile.id), catalogDir),
          ),
        ),
      )
      .mapErr((error) => log.warn("Could not start the chat agents", error));
  };

  /** Asks every agent again, each with a fresh process so changes to its
   * own config show. The fresh process replaces the running one when no
   * session uses that, so later sessions see the same models. */
  const refreshCatalog = () =>
    prepare()
      .andThen((profiles) =>
        ResultAsync.combine(
          profiles.map((profile) => {
            const fresh = spawnConnection(profile);
            return entryOf(profile, okAsync(fresh), catalogDir).map(() => {
              const current = connections.get(profile.id);
              const inUse = [...sessions.values()].some(
                (session) => session.connection === current,
              );
              if (!fresh.isAlive() || (current?.isAlive() && inUse)) {
                fresh.dispose();
                return;
              }
              current?.dispose();
              connections.set(profile.id, fresh);
            });
          }),
        ),
      )
      .map(() => catalog);

  const getCatalog = () => okAsync(catalog);

  // --- Session traffic -----------------------------------------------------

  /** Updates that describe the session rather than the turn. */
  const updateState = (session: Session, update: SessionUpdate) => {
    const { state } = session;
    switch (update.sessionUpdate) {
      case "config_option_update":
        state.configOptions = configOptionsOf(update.configOptions);
        break;
      case "available_commands_update":
        state.commands = commandsOf(update.availableCommands);
        break;
      case "usage_update":
        state.usage = {
          used: update.used,
          size: update.size,
          cost: update.cost
            ? { amount: update.cost.amount, currency: update.cost.currency }
            : undefined,
        };
        break;
      case "session_info_update":
        if (update.title === undefined) return;
        state.title = update.title;
        break;
      default:
        return;
    }
    push(session);
  };

  const requestPermission = (
    turn: Turn,
    permission: RequestPermissionRequest,
  ) =>
    new Promise<RequestPermissionResponse>((resolve) => {
      const approvalId = randomUUID();
      turn.permissions.set(approvalId, {
        toolCallId: permission.toolCall.toolCallId,
        allowOptionIds: new Set(
          permission.options
            .filter((o) => o.kind.startsWith("allow"))
            .map((o) => o.optionId),
        ),
        resolve,
      });
      turn.emit(
        turn.mapper.permissionRequest(
          approvalId,
          permission.toolCall,
          permission.options,
        ),
      );
    });

  const emitQuestion = (turn: Turn, id: string, data: ChatQuestionData) =>
    turn.emit(turn.mapper.data({ type: "data-question", id, data }));

  /** Shows a form elicitation as a question in the chat and waits for the
   * answer. URL elicitations are not supported and get cancelled. */
  const askQuestion = (turn: Turn, request: CreateElicitationRequest) => {
    const questions = questionsOf(request);
    if (!questions)
      return Promise.resolve<CreateElicitationResponse>({ action: "cancel" });
    return new Promise<CreateElicitationResponse>((resolve) => {
      const id = randomUUID();
      const data: ChatQuestionData = {
        message: request.message,
        questions,
        status: "pending",
      };
      turn.questions.set(id, { data, resolve });
      emitQuestion(turn, id, data);
    });
  };

  /** Answers whatever the agent still waits on. ACP wants open permission
   * requests answered as cancelled before the turn can end. */
  const cancelPending = (turn: Turn) => {
    for (const pending of turn.permissions.values())
      pending.resolve({ outcome: { outcome: "cancelled" } });
    turn.permissions.clear();
    for (const [id, pending] of turn.questions) {
      pending.resolve({ action: "cancel" });
      emitQuestion(turn, id, { ...pending.data, status: "cancelled" });
    }
    turn.questions.clear();
  };

  // --- Opening sessions ----------------------------------------------------

  /** Moves the session to the wanted settings, one setting at a time, since
   * a change (a new model) can change what the other settings offer. A
   * setting the agent refuses is logged and skipped. */
  const applyConfig = (
    session: Session,
    wanted: ChatAgentConfig,
  ): DwResultAsync<void> => {
    const [change] = configChangesOf(session.state.configOptions, wanted);
    if (!change) return okAsync();
    const [configId, value] = change;
    const rest = { ...wanted };
    delete rest[configId];
    return session.connection
      .setConfigOption(session.sessionId, configId, value)
      .map((options) => {
        session.state.configOptions = configOptionsOf(options);
      })
      .orElse((error) => {
        log.warn(`Agent refused setting "${configId}"`, error);
        return okAsync();
      })
      .andThen(() => applyConfig(session, rest));
  };

  const createSession = (threadId: string): DwResultAsync<Session> =>
    deps.chatService.getAll().andThen(({ groups, threads }) => {
      const thread = threads.find((t) => t.id === threadId);
      const group = groups.find((g) => g.id === thread?.groupId);
      if (!thread || !group)
        return dwErrAsync<Session>("Chat thread not found.");

      const cwd = join(deps.workspacesDir, thread.folderId);
      return connectionFor(thread.agentProfileId).andThen((connection) =>
        ensureDir(cwd)
          .mapErr(() => ({ message: "Could not create the agent folder." }))
          .andThen(() =>
            ResultAsync.combine([
              connection.initialize(),
              connection.newSession(cwd, group.systemPrompt),
            ]),
          )
          .map(([init, created]): Session => {
            const prompts = init.agentCapabilities?.promptCapabilities;
            const session: Session = {
              threadId,
              cwd,
              profileId: thread.agentProfileId,
              systemPrompt: group.systemPrompt,
              systemPromptApplied: created.systemPromptApplied,
              connection,
              sessionId: created.sessionId,
              seen: [],
              turn: null,
              detach: () => {},
              state: {
                threadId,
                agentName: connection.profileName,
                configOptions: configOptionsOf(created.configOptions),
                commands: [],
                usage: null,
                title: null,
                acceptsImages: prompts?.image === true,
                acceptsFiles: prompts?.embeddedContext === true,
              },
            };
            session.detach = connection.attach(created.sessionId, {
              onUpdate: (update) => {
                updateState(session, update);
                const { turn } = session;
                if (turn) turn.emit(turn.mapper.handleUpdate(update));
              },
              onPermission: (request) =>
                session.turn
                  ? requestPermission(session.turn, request)
                  : Promise.resolve({ outcome: { outcome: "cancelled" } }),
              onElicitation: (request) =>
                session.turn
                  ? askQuestion(session.turn, request)
                  : Promise.resolve({ action: "cancel" }),
            });
            sessions.set(threadId, session);
            return session;
          })
          .andThrough((session) =>
            applyConfig(session, thread.agentConfig ?? {}),
          ),
      );
    });

  /** Finds the thread's session or opens one. A session is reused while the
   * thread keeps its agent and its group's instructions, and the agent is
   * running. */
  const sessionFor = (
    threadId: string,
    options: { fresh?: boolean } = {},
  ): DwResultAsync<Session> =>
    deps.chatService.getAll().andThen(({ groups, threads }) => {
      const thread = threads.find((t) => t.id === threadId);
      const group = groups.find((g) => g.id === thread?.groupId);
      const existing = sessions.get(threadId);
      if (
        existing &&
        !options.fresh &&
        existing.connection.isAlive() &&
        existing.profileId === thread?.agentProfileId &&
        existing.systemPrompt === group?.systemPrompt
      )
        return okAsync(existing);

      // The thread may switch agents while a session starts. Check again once
      // it is up, so the caller does not get the agent switched away from.
      const pending = opening.get(threadId);
      if (pending && !options.fresh)
        return pending.andThen(() => sessionFor(threadId));

      if (existing) closeSession(existing);
      const created = createSession(threadId)
        .andTee(push)
        .andTee(() => opening.delete(threadId))
        .orTee(() => opening.delete(threadId));
      opening.set(threadId, created);
      return created;
    });

  // --- Turns ---------------------------------------------------------------

  /** Saves the files of earlier messages in the agent's folder and returns
   * their paths by message id. The transcript a fresh session starts from
   * names them, since it has no room for the files. */
  const historyAttachments = (
    session: Session,
    history: ChatHistoryEntry[],
  ): DwResultAsync<Map<string, string[]>> => {
    if (session.seen.length > 0 || history.length === 0)
      return okAsync(new Map());
    const ids = new Set(history.map((m) => m.id));
    return deps.chatService.getMessages(session.threadId).andThen((messages) =>
      messages
        .filter((m) => m.role === "user" && ids.has(m.id))
        .reduce<DwResultAsync<Map<string, string[]>>>(
          // one at a time, so files with the same name keep their order
          (result, message) =>
            result.andThen((saved) =>
              saveAttachments(session.cwd, message).map((paths) =>
                saved.set(
                  message.id,
                  paths.filter((path) => path !== null),
                ),
              ),
            ),
          okAsync(new Map()),
        ),
    );
  };

  /** @param send delivers the turn's events to the app that started it */
  const start = (
    send: (event: ChatStreamEvent) => void,
    request: ChatStreamStartRequest,
  ): DwResultAsync<void> => {
    const { streamId, threadId, message, history } = request;
    if (sessions.get(threadId)?.turn)
      return dwErrAsync("This thread is already answering.");

    const historyIds = history.map((m) => m.id);

    return sessionFor(threadId)
      .andThen((session) =>
        // The agent saw a different conversation (a message was edited,
        // retried or restored), so it starts over from the transcript.
        session.seen.length > 0 && !sameIds(session.seen, historyIds)
          ? sessionFor(threadId, { fresh: true })
          : okAsync(session),
      )
      .andThrough((session) => applyConfig(session, request.config))
      .andThen((session) =>
        historyAttachments(session, history).andThen((earlier) =>
          saveAttachments(session.cwd, message).map((paths) => ({
            session,
            earlier,
            paths,
          })),
        ),
      )
      .map(({ session, earlier, paths }) => {
        const preamble: ContentBlock[] = [];
        if (session.seen.length === 0) {
          if (session.systemPrompt && !session.systemPromptApplied)
            preamble.push({
              type: "text",
              text: `<instructions>\n${session.systemPrompt}\n</instructions>`,
            });
          const transcript = transcriptOf(history, earlier);
          if (transcript) preamble.push({ type: "text", text: transcript });
        }

        const turn: Turn = {
          streamId,
          mapper: AcpChunkMapper({
            generateId: randomUUID,
            cwd: session.cwd,
          }),
          permissions: new Map(),
          questions: new Map(),
          emit: (chunks) => {
            for (const chunk of chunks)
              send({ streamId, type: "chunk", chunk });
          },
        };
        session.turn = turn;
        streams.set(streamId, session);

        const startedAt = Date.now();
        const assistantId = randomUUID();
        const config = configValuesOf(session.state.configOptions);
        turn.emit(
          turn.mapper.start(assistantId, {
            createdAt: new Date(startedAt).toISOString(),
            agentProfileId: session.profileId,
            config,
          }),
        );

        const end = () => {
          session.turn = null;
          streams.delete(streamId);
          send({ streamId, type: "end" });
        };

        const blocks = promptBlocksOf(
          message,
          {
            images: session.state.acceptsImages,
            files: session.state.acceptsFiles,
          },
          paths,
        );
        session.connection
          .prompt(session.sessionId, [...preamble, ...blocks])
          .match(
            ({ stopReason, usage }) => {
              cancelPending(turn);
              const finishedAt = Date.now();
              const metadata: ChatMessageMetadata = {
                finishedAt: new Date(finishedAt).toISOString(),
                durationMs: finishedAt - startedAt,
                usage: session.state.usage ?? undefined,
                tokens: tokensOf(usage),
                config,
              };
              session.seen = [...historyIds, message.id, assistantId];
              turn.emit(turn.mapper.finish(stopReason, metadata));
              end();
            },
            (error) => {
              log.error("Chat turn failed", error);
              cancelPending(turn);
              // A failed session is not reused; the next turn opens a fresh
              // one seeded with the conversation.
              closeSession(session);
              turn.emit(turn.mapper.error(error.cause ?? error.message));
              end();
            },
          );
      });
  };

  const respondPermission = (
    streamId: string,
    approvalId: string,
    optionId: string | null,
  ): DwResultAsync<void> => {
    const turn = streams.get(streamId)?.turn;
    const pending = turn?.permissions.get(approvalId);
    if (!turn || !pending)
      return dwErrAsync("This permission request is no longer open.");
    turn.permissions.delete(approvalId);
    pending.resolve(
      optionId
        ? { outcome: { outcome: "selected", optionId } }
        : { outcome: { outcome: "cancelled" } },
    );
    const approved = optionId !== null && pending.allowOptionIds.has(optionId);
    turn.emit(
      turn.mapper.permissionResponse(approvalId, pending.toolCallId, approved),
    );
    return okAsync();
  };

  const respondQuestion = (
    streamId: string,
    questionId: string,
    answers: Record<string, ChatAnswerValue> | null,
  ): DwResultAsync<void> => {
    const turn = streams.get(streamId)?.turn;
    const pending = turn?.questions.get(questionId);
    if (!turn || !pending)
      return dwErrAsync("This question is no longer open.");
    turn.questions.delete(questionId);
    if (answers) {
      pending.resolve({ action: "accept", content: contentOf(answers) });
      emitQuestion(turn, questionId, {
        ...pending.data,
        status: "answered",
        answers,
      });
    } else {
      pending.resolve({ action: "decline" });
      emitQuestion(turn, questionId, { ...pending.data, status: "declined" });
    }
    return okAsync();
  };

  const cancel = (streamId: string) => {
    const session = streams.get(streamId);
    if (!session?.turn) return okAsync();
    cancelPending(session.turn);
    session.connection.cancel(session.sessionId);
    return okAsync();
  };

  // --- Session API ---------------------------------------------------------

  /** Changes a setting of the thread's session, if it has one. A session
   * that is still opening gets it once it is up. Never opens a session: the
   * renderer saves the setting to the thread, and a new session applies it. */
  const setConfigOption = (
    threadId: string,
    configId: string,
    value: ChatConfigValue,
  ): DwResultAsync<ChatSessionState | null> => {
    const set = (session: Session) =>
      session.connection
        .setConfigOption(session.sessionId, configId, value)
        .map((options) => {
          session.state.configOptions = configOptionsOf(options);
          push(session);
          return session.state;
        });
    const pending = opening.get(threadId);
    if (pending) return pending.andThen(set);
    const existing = sessions.get(threadId);
    if (existing?.connection.isAlive()) return set(existing);
    return okAsync(null);
  };

  /** Drops the sessions of deleted threads. */
  const forget = (threadIds: string[]) => {
    for (const threadId of threadIds) {
      const session = sessions.get(threadId);
      if (!session) continue;
      if (session.turn) {
        cancelPending(session.turn);
        session.connection.cancel(session.sessionId);
      }
      closeSession(session);
    }
  };

  const dispose = () => {
    for (const connection of connections.values()) connection.dispose();
    connections.clear();
    sessions.clear();
  };

  return {
    warmUp,
    getCatalog,
    refreshCatalog,
    start,
    cancel,
    respondPermission,
    respondQuestion,
    setConfigOption,
    forget,
    dispose,
  };
}

export type IChatStreamService = ReturnType<typeof ChatStreamService>;
