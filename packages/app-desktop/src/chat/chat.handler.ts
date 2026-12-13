import type {
  ChatAgentProfile,
  ChatAnswerValue,
  ChatConfigValue,
  ChatGroup,
  ChatGroupPatch,
  ChatStreamStartRequest,
  ChatThread,
  ChatThreadPatch,
  DarkwriteChatMessage,
  IChatAPI,
} from "@darkwrite/common";
import type { IpcMainInvokeEvent } from "electron";
import { type HandlerImplements, handler } from "@/types";
import type { IAgentProfileService } from "./agent-profile.service";
import type { IChatService } from "./chat.service";
import type { IChatStreamService } from "./chat-stream.service";

export function ChatAPI(
  chatService: IChatService,
  streamService: IChatStreamService,
  agentProfiles: IAgentProfileService,
): HandlerImplements<IChatAPI> {
  return {
    getAll: handler(() => chatService.getAll()),
    createGroup: handler((group: ChatGroup, firstThread: ChatThread) =>
      chatService.createGroup(group, firstThread),
    ),
    updateGroup: handler((patch: ChatGroupPatch) =>
      chatService.updateGroup(patch),
    ),
    deleteGroup: handler((id: string) =>
      chatService
        .deleteGroup(id)
        .andTee(() => streamService.forget({ groupId: id })),
    ),
    createThread: handler((thread: ChatThread) =>
      chatService.createThread(thread),
    ),
    updateThread: handler((patch: ChatThreadPatch) =>
      chatService.updateThread(patch),
    ),
    deleteThread: handler((id: string) =>
      chatService
        .deleteThread(id)
        .andTee(() => streamService.forget({ threadId: id })),
    ),
    getMessages: handler((threadId: string) =>
      chatService.getMessages(threadId),
    ),
    saveMessages: handler(
      (threadId: string, messages: DarkwriteChatMessage[]) =>
        chatService.saveMessages(threadId, messages),
    ),
    getAgentProfiles: handler(() =>
      agentProfiles.load().map(agentProfiles.getAll),
    ),
    saveAgentProfiles: handler((profiles: ChatAgentProfile[]) =>
      agentProfiles.saveAll(profiles),
    ),
    stream: {
      start: handler(
        (event: IpcMainInvokeEvent, request: ChatStreamStartRequest) =>
          streamService.start(event.sender, request),
        true,
      ),
      cancel: handler((streamId: string) => streamService.cancel(streamId)),
      respondPermission: handler(
        (streamId: string, approvalId: string, optionId: string | null) =>
          streamService.respondPermission(streamId, approvalId, optionId),
      ),
      respondQuestion: handler(
        (
          streamId: string,
          questionId: string,
          answers: Record<string, ChatAnswerValue> | null,
        ) => streamService.respondQuestion(streamId, questionId, answers),
      ),
    },
    session: {
      getCatalog: handler(() => streamService.getCatalog()),
      refreshCatalog: handler(() => streamService.refreshCatalog()),
      setConfigOption: handler(
        (threadId: string, configId: string, value: ChatConfigValue) =>
          streamService.setConfigOption(threadId, configId, value),
      ),
    },
  };
}
