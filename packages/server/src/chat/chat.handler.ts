import type {
  ChatAgentProfile,
  ChatAnswerValue,
  ChatConfigValue,
  ChatGroup,
  ChatGroupPatch,
  ChatStreamEvent,
  ChatStreamStartRequest,
  ChatThread,
  ChatThreadPatch,
  DarkwriteChatMessage,
  IChatAPI,
} from "@darkwrite/common";
import { dwErrAsync } from "@darkwrite/common";
import type { IEventHub } from "@/events/event-hub";
import { currentClientId } from "@/lib/request-context";
import type { IAgentProfileService } from "./agent-profile.service";
import type { IChatService } from "./chat.service";
import type { IChatStreamService } from "./chat-stream.service";

/** Chats, their messages, and the agent turns that answer them. Each turn's
 * events go to the app that started it. */
export function ChatAPI(deps: {
  chatService: IChatService;
  streamService: IChatStreamService;
  agentProfiles: IAgentProfileService;
  events: IEventHub;
}): IChatAPI {
  const { chatService, streamService, agentProfiles, events } = deps;
  const changed = () => events.broadcast({ type: "chats.changed" });

  return {
    getAll: () => chatService.getAll(),
    createGroup: (group: ChatGroup) =>
      chatService.createGroup(group).andTee(changed),
    updateGroup: (patch: ChatGroupPatch) =>
      chatService.updateGroup(patch).andTee(changed),
    deleteGroup: (id: string) =>
      chatService
        .deleteGroup(id)
        .map((threadIds) => streamService.forget(threadIds))
        .andTee(changed),
    createThread: (thread: ChatThread) =>
      chatService.createThread(thread).andTee(changed),
    updateThread: (patch: ChatThreadPatch) =>
      chatService.updateThread(patch).andTee(changed),
    deleteThread: (id: string) =>
      chatService
        .deleteThread(id)
        .andTee(() => streamService.forget([id]))
        .andTee(changed),
    getMessages: (threadId: string) => chatService.getMessages(threadId),
    saveMessages: (threadId: string, messages: DarkwriteChatMessage[]) =>
      chatService
        .saveMessages(threadId, messages)
        .andTee(() => events.broadcast({ type: "chat.messages", threadId })),
    getAgentProfiles: () => agentProfiles.load().map(agentProfiles.getAll),
    saveAgentProfiles: (profiles: ChatAgentProfile[]) =>
      agentProfiles.saveAll(profiles),
    stream: {
      start: (request: ChatStreamStartRequest) => {
        const clientId = currentClientId();
        if (!clientId)
          return dwErrAsync("This app did not say who it is. Reload it.");
        return streamService.start(
          (event: ChatStreamEvent) =>
            events.sendTo(clientId, { type: "chat.stream", event }),
          request,
        );
      },
      cancel: (streamId: string) => streamService.cancel(streamId),
      respondPermission: (
        streamId: string,
        approvalId: string,
        optionId: string | null,
      ) => streamService.respondPermission(streamId, approvalId, optionId),
      respondQuestion: (
        streamId: string,
        questionId: string,
        answers: Record<string, ChatAnswerValue> | null,
      ) => streamService.respondQuestion(streamId, questionId, answers),
    },
    session: {
      getCatalog: () => streamService.getCatalog(),
      refreshCatalog: () => streamService.refreshCatalog(),
      setConfigOption: (
        threadId: string,
        configId: string,
        value: ChatConfigValue,
      ) => streamService.setConfigOption(threadId, configId, value),
    },
  };
}
