import type {
  CreateElicitationRequest,
  ElicitationContentValue,
  ElicitationFormMode,
  ElicitationPropertySchema,
} from "@agentclientprotocol/sdk";
import type {
  ChatAnswerValue,
  ChatQuestion,
  ChatQuestionOption,
} from "@darkwrite/common";

/** OpenCode pairs every choice field with a free-text twin named
 * `<id>_custom`. It becomes the "Other" answer of the choice. */
const CUSTOM_SUFFIX = "_custom";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const text = (value: unknown) =>
  typeof value === "string" && value.length > 0 ? value : undefined;

/** Reads `oneOf`/`anyOf` titled options or a plain `enum`. */
function optionsOf(source: unknown): ChatQuestionOption[] {
  if (!isRecord(source)) return [];
  const titled = source.oneOf ?? source.anyOf;
  if (Array.isArray(titled))
    return titled.flatMap((option): ChatQuestionOption[] => {
      if (!isRecord(option) || typeof option.const !== "string") return [];
      return [
        {
          value: option.const,
          label: text(option.title) ?? option.const,
          description: text(option.description),
        },
      ];
    });
  if (Array.isArray(source.enum))
    return source.enum.flatMap((value): ChatQuestionOption[] =>
      typeof value === "string" ? [{ value, label: value }] : [],
    );
  return [];
}

function questionOf(
  id: string,
  schema: ElicitationPropertySchema,
  required: boolean,
): ChatQuestion {
  const title = text(isRecord(schema) ? schema.title : undefined);
  const description = text(isRecord(schema) ? schema.description : undefined);
  // Agents often leave out the title (OpenCode's web search question only
  // describes its "choice" field). The key is a last resort, not a heading.
  const base = {
    id,
    title: title ?? description ?? id,
    description: title ? description : undefined,
    required,
  };
  switch (schema.type) {
    case "boolean":
      return { ...base, kind: "boolean", options: [] };
    case "number":
    case "integer":
      return { ...base, kind: "number", options: [] };
    case "array": {
      const options = optionsOf("items" in schema ? schema.items : undefined);
      return { ...base, kind: "multi", options };
    }
    default: {
      const options = optionsOf(schema);
      return options.length > 0
        ? { ...base, kind: "single", options }
        : { ...base, kind: "text", options: [] };
    }
  }
}

/** The request type keeps an open-ended member for future modes, so a check
 * of `mode` alone does not narrow it to a form. */
const isForm = (
  request: CreateElicitationRequest,
): request is CreateElicitationRequest & ElicitationFormMode =>
  request.mode === "form" &&
  "requestedSchema" in request &&
  isRecord(request.requestedSchema);

/** Turns a form elicitation into questions the renderer can show. Returns
 * null for URL elicitations and unknown modes. */
export function questionsOf(
  request: CreateElicitationRequest,
): ChatQuestion[] | null {
  if (!isForm(request)) return null;
  const schema = request.requestedSchema;
  const properties = schema.properties ?? {};
  const required = new Set(schema.required ?? []);

  const questions = Object.entries(properties).map(([id, property]) =>
    questionOf(id, property, required.has(id)),
  );
  const byId = new Map(questions.map((q) => [q.id, q]));
  const twins = new Set<string>();
  for (const question of questions) {
    if (!question.id.endsWith(CUSTOM_SUFFIX)) continue;
    const owner = byId.get(question.id.slice(0, -CUSTOM_SUFFIX.length));
    if (!owner || question.kind !== "text") continue;
    if (owner.kind !== "single" && owner.kind !== "multi") continue;
    owner.customId = question.id;
    twins.add(question.id);
  }
  return questions.filter((q) => !twins.has(q.id));
}

/** Builds the `accept` content from the person's answers, leaving out empty
 * ones. */
export function contentOf(
  answers: Record<string, ChatAnswerValue>,
): Record<string, ElicitationContentValue> {
  const content: Record<string, ElicitationContentValue> = {};
  for (const [id, value] of Object.entries(answers)) {
    if (value === "" || (Array.isArray(value) && value.length === 0)) continue;
    content[id] = value;
  }
  return content;
}
