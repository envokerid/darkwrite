import type {
  ChatAgentProfile,
  ChatConfigOption,
  ChatConfigSelectOption,
  ChatConfigValue,
} from "@darkwrite/common";
import { ChevronDownIcon, SlidersHorizontalIcon } from "lucide-react";
import { Fragment, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ai-elements/dropdown-menu";
import { InputGroupButton } from "@/components/ai-elements/input-group";
import {
  ModelPicker,
  type ModelPickerModel,
  type ModelPickerProvider,
} from "@/components/ai-elements/model-picker";
import { useAppDispatch, useAppSelector } from "@/features/store/hooks";
import { reportChatError } from "../lib/report-chat-error";
import { refreshChatAgentCatalog } from "../store/chat.thunk";
import { selectChatAgentCatalog } from "../store/chat-selectors";

type SelectOption = Extract<ChatConfigOption, { type: "select" }>;
type BooleanOption = Extract<ChatConfigOption, { type: "boolean" }>;

/** Settings shown as their own menu, in this order, after the model picker.
 * Other select settings and every boolean setting go into the overflow
 * menu. */
const PRIMARY_CATEGORIES = ["thought_level", "mode"];

/** Claude's fast mode and ultracode settings, which the composer leaves
 * out. */
const HIDDEN_OPTIONS = new Set(["fast", "ultracode"]);

const rank = (option: ChatConfigOption) => {
  const index = PRIMARY_CATEGORIES.indexOf(option.category ?? "");
  return index === -1 ? PRIMARY_CATEGORIES.length : index;
};

function groupsOf(options: ChatConfigSelectOption[]) {
  const groups = new Map<string, ChatConfigSelectOption[]>();
  for (const option of options) {
    const key = option.group ?? "";
    groups.set(key, [...(groups.get(key) ?? []), option]);
  }
  return [...groups];
}

/** Claude lists a "Default (recommended)" model whose description names the
 * model it stands for. The picker leaves it out. */
const DEFAULT_MODEL = "default";

/** Agents list models as one flat select. ACP groups name the provider;
 * without them, OpenCode's "Provider / Model" names do. */
const modelsOf = (option: SelectOption | undefined): ModelPickerModel[] =>
  (option?.options ?? [])
    .filter((item) => item.value !== DEFAULT_MODEL)
    .map((item) => {
      const [prefix, ...rest] = item.name.split(" / ");
      const split = !item.group && rest.length > 0;
      return {
        id: item.value,
        name: split ? rest.join(" / ") : item.name,
        description: item.description,
        group: item.group ?? (split ? prefix : undefined),
      };
    });

/** The selected model, with the default entry resolved to the model it
 * names. */
function currentModelOf(option: SelectOption | undefined) {
  if (option?.currentValue !== DEFAULT_MODEL) return option?.currentValue;
  const fallback = option.options.find((o) => o.value === DEFAULT_MODEL);
  return option.options.find(
    (o) => o.value !== DEFAULT_MODEL && o.name === fallback?.description,
  )?.value;
}

/** The model picker. Its rail lists the agents (harnesses); picking another
 * one switches the chat group to it. Every agent's models come from the
 * catalog read at app start, so browsing and switching never wait for an
 * agent. */
function ModelMenu({
  option,
  agents,
  agentId,
  running,
  disabled,
  onChange,
  onAgentChange,
}: {
  option: SelectOption | undefined;
  agents: ChatAgentProfile[];
  agentId: string;
  running: boolean;
  disabled: boolean;
  onChange: (value: string) => void;
  onAgentChange: (agentId: string) => void;
}) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const catalog = useAppSelector(selectChatAgentCatalog);
  const [refreshing, setRefreshing] = useState(false);
  const providers = useMemo(
    (): ModelPickerProvider[] =>
      agents.map((agent) => {
        const entry = catalog[agent.id];
        // The group's agent shows its current values; the others show the
        // catalog's.
        const models =
          agent.id === agentId
            ? option
            : entry?.configOptions.find(
                (o): o is SelectOption =>
                  o.type === "select" && o.category === "model",
              );
        return {
          id: agent.id,
          name: agent.name,
          loading: !entry,
          models: modelsOf(models),
        };
      }),
    [agents, agentId, option, catalog],
  );
  const refresh = () => {
    setRefreshing(true);
    reportChatError(dispatch(refreshChatAgentCatalog())).then(() =>
      setRefreshing(false),
    );
  };
  const agentName = agents.find((agent) => agent.id === agentId)?.name;
  return (
    <ModelPicker
      providers={providers}
      value={running ? currentModelOf(option) : undefined}
      defaultProviderId={agentId}
      onValueChange={(modelId) => onChange(modelId)}
      onProviderChange={(id) => {
        if (id !== agentId) onAgentChange(id);
      }}
      onRefresh={refresh}
      refreshing={refreshing}
      disabled={disabled}
      render={
        <InputGroupButton
          size="sm"
          variant="ghost"
          className="max-w-48 shrink-0 px-2"
        />
      }
      labels={{
        placeholder: agentName ?? option?.name ?? t("chat.model.model"),
        search: t("chat.model.search"),
        clearSearch: t("chat.model.clearSearch"),
        providers: t("chat.model.agents"),
        noModels: t("chat.model.noModels"),
        loading: t("chat.model.loading"),
        refresh: t("chat.model.refresh"),
        results: (count) => t("chat.model.results", { count }),
        noMatches: (query) => t("chat.model.noMatches", { query }),
        capabilities: {
          reasoning: t("chat.model.reasoning"),
          image: t("chat.model.image"),
        },
      }}
    />
  );
}

function SelectMenu({
  option,
  disabled,
  onChange,
}: {
  option: SelectOption;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const current = option.options.find((o) => o.value === option.currentValue);
  const label = current?.name ?? option.currentValue;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        render={
          <InputGroupButton
            size="sm"
            variant="ghost"
            aria-label={`${option.name}: ${label}`}
            className="max-w-48 shrink-0 px-2"
          />
        }
      >
        <span className="text-muted-foreground">{option.name}</span>
        <span className="truncate">{label}</span>
        <ChevronDownIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="max-h-80 min-w-48 overflow-y-auto"
      >
        <DropdownMenuRadioGroup
          value={option.currentValue}
          onValueChange={(value: string) => onChange(value)}
        >
          {groupsOf(option.options).map(([group, items], index) => (
            <Fragment key={group || "default"}>
              {index > 0 && <DropdownMenuSeparator />}
              <DropdownMenuGroup>
                <DropdownMenuLabel>{group || option.name}</DropdownMenuLabel>
                {items.map((item) => (
                  <DropdownMenuRadioItem
                    key={item.value}
                    value={item.value}
                    closeOnClick
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate">{item.name}</span>
                      {item.description && (
                        <span className="truncate text-xs text-muted-foreground">
                          {item.description}
                        </span>
                      )}
                    </span>
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuGroup>
            </Fragment>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function OverflowMenu({
  selects,
  toggles,
  disabled,
  onChange,
}: {
  selects: SelectOption[];
  toggles: BooleanOption[];
  disabled: boolean;
  onChange: (configId: string, value: ChatConfigValue) => void;
}) {
  const { t } = useTranslation();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        render={
          <InputGroupButton
            size="icon-sm"
            variant="ghost"
            aria-label={t("chat.config.more")}
          />
        }
      >
        <SlidersHorizontalIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 overflow-y-auto">
        {selects.map((option, index) => (
          <Fragment key={option.id}>
            {index > 0 && <DropdownMenuSeparator />}
            <DropdownMenuGroup>
              <DropdownMenuLabel>{option.name}</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={option.currentValue}
                onValueChange={(value: string) => onChange(option.id, value)}
              >
                {option.options.map((item) => (
                  <DropdownMenuRadioItem
                    key={item.value}
                    value={item.value}
                    closeOnClick
                  >
                    {item.name}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
          </Fragment>
        ))}
        {selects.length > 0 && toggles.length > 0 && <DropdownMenuSeparator />}
        {toggles.map((option) => (
          <DropdownMenuCheckboxItem
            key={option.id}
            checked={option.currentValue}
            onCheckedChange={(checked: boolean) => onChange(option.id, checked)}
          >
            {option.name}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The agent and its session settings in the prompt input: the agent and
 * the model share the model picker, the effort and the mode get their own
 * menus, the rest share an overflow menu. */
export function ChatModelSelector({
  options,
  agents,
  agentId,
  running,
  disabled,
  onChange,
  onAgentChange,
}: {
  /** The open session's settings, empty while there is none. */
  options: ChatConfigOption[];
  agents: ChatAgentProfile[];
  /** The chat group's agent. */
  agentId: string;
  /** Whether the agent's settings are known, from its session or from the
   * catalog read at app start. */
  running: boolean;
  disabled: boolean;
  onChange: (configId: string, value: ChatConfigValue) => void;
  onAgentChange: (agentId: string) => void;
}) {
  const current = running
    ? options.filter((o) => !HIDDEN_OPTIONS.has(o.id))
    : [];
  const model = current.find(
    (o): o is SelectOption => o.type === "select" && o.category === "model",
  );
  const selects = current.filter(
    (o): o is SelectOption =>
      o.type === "select" && o !== model && o.options.length > 1,
  );
  const primary = selects
    .filter((o) => rank(o) < PRIMARY_CATEGORIES.length)
    .toSorted((a, b) => rank(a) - rank(b));
  const secondary = selects.filter((o) => !primary.includes(o));
  const toggles = current.filter(
    (o): o is BooleanOption => o.type === "boolean",
  );

  return (
    <>
      <ModelMenu
        option={model}
        agents={agents}
        agentId={agentId}
        running={running}
        disabled={disabled}
        onChange={(value) => model && onChange(model.id, value)}
        onAgentChange={onAgentChange}
      />
      {primary.map((option) => (
        <SelectMenu
          key={option.id}
          option={option}
          disabled={disabled}
          onChange={(value) => onChange(option.id, value)}
        />
      ))}
      {(secondary.length > 0 || toggles.length > 0) && (
        <OverflowMenu
          selects={secondary}
          toggles={toggles}
          disabled={disabled}
          onChange={onChange}
        />
      )}
    </>
  );
}
