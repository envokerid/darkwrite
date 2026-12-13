import type {
  ChatConfigOption,
  ChatConfigSelectOption,
  ChatConfigValue,
} from "@darkwrite/common";
import { ChevronDownIcon, SlidersHorizontalIcon } from "lucide-react";
import { Fragment } from "react";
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

type SelectOption = Extract<ChatConfigOption, { type: "select" }>;
type BooleanOption = Extract<ChatConfigOption, { type: "boolean" }>;

/** Settings shown as their own menu, in this order. Other select settings
 * and every boolean setting go into the overflow menu. */
const PRIMARY_CATEGORIES = ["model", "thought_level", "mode"];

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
            className="max-w-48 shrink-0"
          />
        }
      >
        {option.category !== "model" && (
          <span className="text-muted-foreground">{option.name}</span>
        )}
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

/** The agent's session settings in the prompt input: the model, the effort
 * and the mode get their own menus, the rest share an overflow menu. Built
 * after the AI Elements Model Selector. */
export function ChatModelSelector({
  options,
  disabled,
  onChange,
}: {
  options: ChatConfigOption[];
  disabled: boolean;
  onChange: (configId: string, value: ChatConfigValue) => void;
}) {
  const selects = options.filter(
    (o): o is SelectOption => o.type === "select" && o.options.length > 1,
  );
  const primary = selects
    .filter((o) => rank(o) < PRIMARY_CATEGORIES.length)
    .toSorted((a, b) => rank(a) - rank(b));
  const secondary = selects.filter((o) => !primary.includes(o));
  const toggles = options.filter(
    (o): o is BooleanOption => o.type === "boolean",
  );

  return (
    <>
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
