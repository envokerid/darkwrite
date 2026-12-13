import type {
  ChatAnswerValue,
  ChatQuestion,
  ChatQuestionData,
} from "@darkwrite/common";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { DarkwriteAPIClient } from "@/api/api-client";
import { Button } from "@/components/ai-elements/button";
import { Input } from "@/components/ai-elements/input";
import {
  Questionnaire,
  QuestionnaireActions,
  QuestionnaireChoice,
  QuestionnaireChoiceDescription,
  QuestionnaireChoices,
  QuestionnaireDescription,
  QuestionnaireInput,
  QuestionnaireItem,
  QuestionnaireNext,
  QuestionnairePrevious,
  QuestionnaireProgress,
  QuestionnaireSkip,
  QuestionnaireSubmit,
  QuestionnaireTitle,
} from "@/components/ai-elements/questionnaire";
import notify from "@/features/notifications/notify";
import { getOpenStreamId } from "../lib/ipc-chat-transport";

/** Reads one question's answer from the submitted form. */
function answerOf(
  form: FormData,
  question: ChatQuestion,
): ChatAnswerValue | undefined {
  const values = form
    .getAll(question.id)
    .flatMap((v) => (typeof v === "string" && v !== "" ? [v] : []));
  switch (question.kind) {
    case "multi":
      return values;
    case "boolean":
      return values[0] === undefined ? undefined : values[0] === "true";
    case "number": {
      const number = Number(values[0]);
      return values[0] === undefined || Number.isNaN(number)
        ? undefined
        : number;
    }
    default:
      return values[0];
  }
}

function QuestionField({ question }: { question: ChatQuestion }) {
  const { t } = useTranslation();
  const choices =
    question.kind === "boolean"
      ? [
          { value: "true", label: t("chat.question.yes") },
          { value: "false", label: t("chat.question.no") },
        ]
      : question.options;
  return (
    <QuestionnaireItem
      name={question.id}
      multiple={question.kind === "multi"}
      required={question.required}
    >
      <QuestionnaireTitle>{question.title}</QuestionnaireTitle>
      {question.description && (
        <QuestionnaireDescription>
          {question.description}
        </QuestionnaireDescription>
      )}
      {choices.length > 0 ? (
        <QuestionnaireChoices>
          {choices.map((choice) => (
            <QuestionnaireChoice key={choice.value} value={choice.value}>
              {choice.label}
              {"description" in choice && choice.description && (
                <QuestionnaireChoiceDescription>
                  {choice.description}
                </QuestionnaireChoiceDescription>
              )}
            </QuestionnaireChoice>
          ))}
        </QuestionnaireChoices>
      ) : (
        <QuestionnaireInput
          type={question.kind === "number" ? "number" : "text"}
          placeholder={t("chat.question.placeholder")}
        />
      )}
      {question.customId && (
        <Input
          name={question.customId}
          placeholder={t("chat.question.other")}
          className="mt-2"
        />
      )}
    </QuestionnaireItem>
  );
}

/** A question the agent asked through ACP elicitation, shown with the AI
 * Elements Questionnaire. The answer goes back to the waiting agent. */
export function ChatQuestionForm({
  questionId,
  data,
  threadId,
}: {
  questionId: string;
  data: ChatQuestionData;
  threadId: string;
}) {
  const { t } = useTranslation();
  const [sending, setSending] = useState(false);

  const respond = (answers: Record<string, ChatAnswerValue> | null) => {
    const streamId = getOpenStreamId(threadId);
    if (!streamId) {
      notify.error(t("chat.question.expired"));
      return;
    }
    setSending(true);
    DarkwriteAPIClient.chat.stream
      .respondQuestion(streamId, questionId, answers)
      .orTee((error) => {
        setSending(false);
        notify.error(error.message);
      });
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const answers: Record<string, ChatAnswerValue> = {};
    for (const question of data.questions) {
      const answer = answerOf(form, question);
      if (answer !== undefined) answers[question.id] = answer;
      if (!question.customId) continue;
      const custom = form.get(question.customId);
      if (typeof custom === "string" && custom.trim())
        answers[question.customId] = custom.trim();
    }
    respond(answers);
  };

  const several = data.questions.length > 1;
  return (
    <div className="flex flex-col gap-3 rounded-2xl border bg-muted/30 p-4">
      {data.message && data.message !== "Questions" && (
        <p className="text-sm text-muted-foreground">{data.message}</p>
      )}
      <Questionnaire onSubmit={onSubmit} shortcuts="numbers">
        {several && <QuestionnaireProgress />}
        {data.questions.map((question) => (
          <QuestionField key={question.id} question={question} />
        ))}
        <QuestionnaireActions>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={sending}
            onClick={() => respond(null)}
          >
            {t("chat.question.decline")}
          </Button>
          {several && <QuestionnairePrevious size="sm" />}
          {several && <QuestionnaireSkip size="sm" />}
          {several && <QuestionnaireNext size="sm" />}
          <QuestionnaireSubmit size="sm" disabled={sending}>
            {t("chat.question.submit")}
          </QuestionnaireSubmit>
        </QuestionnaireActions>
      </Questionnaire>
    </div>
  );
}
