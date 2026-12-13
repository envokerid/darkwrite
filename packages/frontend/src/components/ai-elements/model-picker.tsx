"use client";

import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { cn } from "cn";
import {
  BrainIcon,
  CheckIcon,
  ChevronDownIcon,
  ImageIcon,
  type LucideIcon,
  RefreshCwIcon,
  SearchIcon,
  XIcon,
} from "lucide-react";
import {
  Fragment,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type SVGProps,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { Spinner } from "./spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "./tooltip";

/* Model picker with a provider rail, search and capability chips. Adapted
 * from https://21st.dev/@AdiKodez/components/model-picker: Base UI instead of
 * Radix, without the thinking effort track, and with rail entries that load
 * their models on demand. */

type IconProps = SVGProps<SVGSVGElement>;

function OpenAIIcon(props: IconProps) {
  return (
    <svg
      aria-hidden="true"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 256 260"
      fill="currentColor"
      {...props}
    >
      <path d="M239.184 106.203a64.716 64.716 0 0 0-5.576-53.103C219.452 28.459 191 15.784 163.213 21.74A65.586 65.586 0 0 0 52.096 45.22a64.716 64.716 0 0 0-43.23 31.36c-14.31 24.602-11.061 55.634 8.033 76.74a64.665 64.665 0 0 0 5.525 53.102c14.174 24.65 42.644 37.324 70.446 31.36a64.72 64.72 0 0 0 48.754 21.744c28.481.025 53.714-18.361 62.414-45.481a64.767 64.767 0 0 0 43.229-31.36c14.137-24.558 10.875-55.423-8.083-76.483Zm-97.56 136.338a48.397 48.397 0 0 1-31.105-11.255l1.535-.87 51.67-29.825a8.595 8.595 0 0 0 4.247-7.367v-72.85l21.845 12.636c.218.111.37.32.409.563v60.367c-.056 26.818-21.783 48.545-48.601 48.601Zm-104.466-44.61a48.345 48.345 0 0 1-5.781-32.589l1.534.921 51.722 29.826a8.339 8.339 0 0 0 8.441 0l63.181-36.425v25.221a.87.87 0 0 1-.358.665l-52.335 30.184c-23.257 13.398-52.97 5.431-66.404-17.803ZM23.549 85.38a48.499 48.499 0 0 1 25.58-21.333v61.39a8.288 8.288 0 0 0 4.195 7.316l62.874 36.272-21.845 12.636a.819.819 0 0 1-.767 0L41.353 151.53c-23.211-13.454-31.171-43.144-17.804-66.405v.256Zm179.466 41.695-63.08-36.63L161.73 77.86a.819.819 0 0 1 .768 0l52.233 30.184a48.6 48.6 0 0 1-7.316 87.635v-61.391a8.544 8.544 0 0 0-4.4-7.213Zm21.742-32.69-1.535-.922-51.619-30.081a8.39 8.39 0 0 0-8.492 0L99.98 99.808V74.587a.716.716 0 0 1 .307-.665l52.233-30.133a48.652 48.652 0 0 1 72.236 50.391v.205ZM88.061 139.097l-21.845-12.585a.87.87 0 0 1-.41-.614V65.685a48.652 48.652 0 0 1 79.757-37.346l-1.535.87-51.67 29.825a8.595 8.595 0 0 0-4.246 7.367l-.051 72.697Zm11.868-25.58 28.138-16.217 28.188 16.218v32.434l-28.086 16.218-28.188-16.218-.052-32.434Z" />
    </svg>
  );
}

function ClaudeIcon(props: IconProps) {
  return (
    <svg
      aria-hidden="true"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 256 257"
      fill="#D97757"
      {...props}
    >
      <path d="m50.228 170.321 50.357-28.257.843-2.463-.843-1.361h-2.462l-8.426-.518-28.775-.778-24.952-1.037-24.175-1.296-6.092-1.297L0 125.796l.583-3.759 5.12-3.434 7.324.648 16.202 1.101 24.304 1.685 17.629 1.037 26.118 2.722h4.148l.583-1.685-1.426-1.037-1.101-1.037-25.147-17.045-27.22-18.017-14.258-10.37-7.713-5.25-3.888-4.925-1.685-10.758 7-7.713 9.397.649 2.398.648 9.527 7.323 20.35 15.75L94.817 91.9l3.889 3.24 1.555-1.102.195-.777-1.75-2.917-14.453-26.118-15.425-26.572-6.87-11.018-1.814-6.61c-.648-2.723-1.102-4.991-1.102-7.778l7.972-10.823L71.42 0 82.05 1.426l4.472 3.888 6.61 15.101 10.694 23.786 16.591 32.34 4.861 9.592 2.592 8.879.973 2.722h1.685v-1.556l1.36-18.211 2.528-22.36 2.463-28.776.843-8.1 4.018-9.722 7.971-5.25 6.222 2.981 5.12 7.324-.713 4.73-3.046 19.768-5.962 30.98-3.889 20.739h2.268l2.593-2.593 10.499-13.934 17.628-22.036 7.778-8.749 9.073-9.657 5.833-4.601h11.018l8.1 12.055-3.628 12.443-11.342 14.388-9.398 12.184-13.48 18.147-8.426 14.518.778 1.166 2.01-.194 30.46-6.481 16.462-2.982 19.637-3.37 8.88 4.148.971 4.213-3.5 8.62-20.998 5.184-24.628 4.926-36.682 8.685-.454.324.519.648 16.526 1.555 7.065.389h17.304l32.21 2.398 8.426 5.574 5.055 6.805-.843 5.184-12.962 6.611-17.498-4.148-40.83-9.721-14-3.5h-1.944v1.167l11.666 11.406 21.387 19.314 26.767 24.887 1.36 6.157-3.434 4.86-3.63-.518-23.526-17.693-9.073-7.972-20.545-17.304h-1.36v1.814l4.73 6.935 25.017 37.59 1.296 11.536-1.814 3.76-6.481 2.268-7.13-1.297-14.647-20.544-15.1-23.138-12.185-20.739-1.49.843-7.194 77.448-3.37 3.953-7.778 2.981-6.48-4.925-3.436-7.972 3.435-15.749 4.148-20.544 3.37-16.333 3.046-20.285 1.815-6.74-.13-.454-1.49.194-15.295 20.999-23.267 31.433-18.406 19.702-4.407 1.75-7.648-3.954.713-7.064 4.277-6.286 25.47-32.405 15.36-20.092 9.917-11.6-.065-1.686h-.583L44.07 198.125l-12.055 1.555-5.185-4.86.648-7.972 2.463-2.593 20.35-13.999-.064.065Z" />
    </svg>
  );
}

function GeminiIcon(props: IconProps) {
  const rawId = useId();
  const id = rawId.replace(/:/g, "");
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 296 298"
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      {...props}
    >
      <mask
        id={`${id}-mask`}
        width="296"
        height="298"
        x="0"
        y="0"
        maskUnits="userSpaceOnUse"
        style={{ maskType: "alpha" }}
      >
        <path
          fill="#3186FF"
          d="M141.201 4.886c2.282-6.17 11.042-6.071 13.184.148l5.985 17.37a184.004 184.004 0 0 0 111.257 113.049l19.304 6.997c6.143 2.227 6.156 10.91.02 13.155l-19.35 7.082a184.001 184.001 0 0 0-109.495 109.385l-7.573 20.629c-2.241 6.105-10.869 6.121-13.133.025l-7.908-21.296a184 184 0 0 0-109.02-108.658l-19.698-7.239c-6.102-2.243-6.118-10.867-.025-13.132l20.083-7.467A183.998 183.998 0 0 0 133.291 26.28l7.91-21.394Z"
        />
      </mask>
      <g mask={`url(#${id}-mask)`}>
        <g filter={`url(#${id}-b)`}>
          <ellipse cx="163" cy="149" fill="#3689FF" rx="196" ry="159" />
        </g>
        <g filter={`url(#${id}-c)`}>
          <ellipse cx="33.5" cy="142.5" fill="#F6C013" rx="68.5" ry="72.5" />
        </g>
        <g filter={`url(#${id}-d)`}>
          <ellipse cx="19.5" cy="148.5" fill="#F6C013" rx="68.5" ry="72.5" />
        </g>
        <g filter={`url(#${id}-e)`}>
          <path
            fill="#FA4340"
            d="M194 10.5C172 82.5 65.5 134.333 22.5 135L144-66l50 76.5Z"
          />
        </g>
        <g filter={`url(#${id}-f)`}>
          <path
            fill="#FA4340"
            d="M190.5-12.5C168.5 59.5 62 111.333 19 112L140.5-89l50 76.5Z"
          />
        </g>
        <g filter={`url(#${id}-g)`}>
          <path
            fill="#14BB69"
            d="M194.5 279.5C172.5 207.5 66 155.667 23 155l121.5 201 50-76.5Z"
          />
        </g>
        <g filter={`url(#${id}-h)`}>
          <path
            fill="#14BB69"
            d="M196.5 320.5C174.5 248.5 68 196.667 25 196l121.5 201 50-76.5Z"
          />
        </g>
      </g>
      <defs>
        {(
          [
            ["b", 464, 390, -69, -46, 18],
            ["c", 265, 273, -99, 6, 32],
            ["d", 265, 273, -113, 12, 32],
            ["e", 299.5, 329, -41.5, -130, 32],
            ["f", 299.5, 329, -45, -153, 32],
            ["g", 299.5, 329, -41, 91, 32],
            ["h", 299.5, 329, -39, 132, 32],
          ] as const
        ).map(([key, width, height, x, y, blur]) => (
          <filter
            key={key}
            id={`${id}-${key}`}
            width={width}
            height={height}
            x={x}
            y={y}
            colorInterpolationFilters="sRGB"
            filterUnits="userSpaceOnUse"
          >
            <feFlood floodOpacity="0" result="BackgroundImageFix" />
            <feBlend
              in="SourceGraphic"
              in2="BackgroundImageFix"
              result="shape"
            />
            <feGaussianBlur result="blur" stdDeviation={blur} />
          </filter>
        ))}
      </defs>
    </svg>
  );
}

/** The OpenCode mark from svgl.app, cropped to the glyph and drawn in the
 * current color, with its lighter inner block at reduced opacity. */
function OpenCodeIcon(props: IconProps) {
  return (
    <svg
      aria-hidden="true"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="128 96 256 320"
      fill="currentColor"
      {...props}
    >
      <path d="M320 224V352H192V224H320Z" opacity={0.35} />
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M384 416H128V96H384V416ZM320 160H192V352H320V160Z"
      />
    </svg>
  );
}

function GrokIcon(props: IconProps) {
  return (
    <svg
      aria-hidden="true"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 1024 1024"
      fill="currentColor"
      {...props}
    >
      <path d="M395.479 633.828 735.91 381.105c16.689-12.39 40.544-7.557 48.496 11.687 41.854 101.493 23.155 223.461-60.118 307.204-83.272 83.743-199.137 102.108-305.041 60.281l-115.691 53.866c165.934 114.059 367.431 85.852 493.345-40.861 99.875-100.439 130.807-237.345 101.884-360.806l.262.263c-41.942-181.369 10.311-253.865 117.353-402.107 2.53-3.515 5.07-7.03 7.6-10.632L883.144 141.651v-.439L395.392 633.916" />
      <path d="M325.226 695.251C206.128 580.84 226.662 403.776 328.285 301.668c75.146-75.571 198.264-106.414 305.741-61.072l115.428-53.602c-20.797-15.114-47.448-31.371-78.03-42.794-138.234-57.206-303.731-28.735-416.101 84.182C147.234 337.081 113.244 504.215 171.613 646.833c43.603 106.59-27.874 181.985-99.875 258.083C46.224 931.893 20.622 958.87 0 987.429l325.139-292.09" />
    </svg>
  );
}

/** Built-in marks, keyed by provider id. Other providers show their initial
 * unless they pass an icon. */
const PROVIDER_ICONS: Record<string, (props: IconProps) => ReactNode> = {
  openai: OpenAIIcon,
  anthropic: ClaudeIcon,
  claude: ClaudeIcon,
  opencode: OpenCodeIcon,
  google: GeminiIcon,
  xai: GrokIcon,
};

export type ModelCapability = "reasoning" | "image";

export type ModelPickerModel = {
  id: string;
  name: string;
  description?: string;
  /** Defaults to true. False leaves the row out of the list. */
  available?: boolean;
  /** Corner chips. Reasoning means the model can think. Image means it takes
   * or makes images. */
  capabilities?: readonly ModelCapability[];
  /** A heading the model is listed under, inside its rail entry. */
  group?: string;
};

export type ModelPickerProvider = {
  id: string;
  name: string;
  icon?: ReactNode;
  models: ModelPickerModel[];
  /** The models are on their way. The rail entry shows a spinner list. */
  loading?: boolean;
};

/** Every string the picker shows, so callers can translate them. */
export type ModelPickerLabels = {
  placeholder: string;
  search: string;
  clearSearch: string;
  providers: string;
  noModels: string;
  loading: string;
  refresh: string;
  /** The heading above search results. */
  results: (count: number) => string;
  noMatches: (query: string) => string;
  capabilities: Record<ModelCapability, string>;
};

export const defaultModelPickerLabels: ModelPickerLabels = {
  placeholder: "Select a model",
  search: "Search models",
  clearSearch: "Clear search",
  providers: "Providers",
  noModels: "No models available",
  loading: "Loading models",
  refresh: "Refresh models",
  results: (count) => `${count} ${count === 1 ? "result" : "results"}`,
  noMatches: (query) => `No models match "${query}"`,
  capabilities: { reasoning: "Reasoning", image: "Image" },
};

export type ModelPickerProps = {
  providers: readonly ModelPickerProvider[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (modelId: string, providerId: string) => void;
  /** The rail entry to open on while no model is selected. */
  defaultProviderId?: string;
  /** Called when a rail entry is picked, e.g. to load its models. */
  onProviderChange?: (providerId: string) => void;
  /** Shows a refresh button that asks for the models again. */
  onRefresh?: () => void;
  /** The refresh is running. Spins the button and disables it. */
  refreshing?: boolean;
  /** Close the popover as soon as a model is picked. */
  closeOnSelect?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  disabled?: boolean;
  side?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
  labels?: Partial<ModelPickerLabels>;
  /** Replaces the trigger element, e.g. with a toolbar button. The picker
   * fills it with the provider mark, the model name and a chevron. */
  render?: ReactElement;
  className?: string;
};

const CAPABILITY_ICON: Record<ModelCapability, LucideIcon> = {
  reasoning: BrainIcon,
  image: ImageIcon,
};

/** One accent per capability so the icons read apart inside the shared
 * pill. */
const CAPABILITY_ACCENT: Record<ModelCapability, string> = {
  reasoning: "text-violet-500 dark:text-violet-400",
  image: "text-teal-500 dark:text-teal-400",
};

const THIN_SCROLLBAR =
  "[scrollbar-color:var(--color-border)_transparent] [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border [&::-webkit-scrollbar-track]:bg-transparent";

/** The provider rail is narrow, a visible track would eat the icons. */
const HIDDEN_SCROLLBAR = "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden";

const EASE =
  "duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none";

const isAvailable = (model: ModelPickerModel) => model.available !== false;

const visibleModels = (provider: ModelPickerProvider) =>
  provider.models.filter(isAvailable);

/** Rail entries stay unless every model they list is unavailable. Entries
 * without models are kept, they may load them when picked. */
const hasRail = (provider: ModelPickerProvider) =>
  provider.models.length === 0 || visibleModels(provider).length > 0;

/** Splits rows into runs that share a group heading. Indexes stay flat so
 * keyboard navigation crosses headings. */
function sectionsOf<T extends { model: ModelPickerModel }>(rows: T[]) {
  const sections: { group: string | undefined; rows: [T, number][] }[] = [];
  rows.forEach((row, index) => {
    const last = sections.at(-1);
    if (last && last.group === row.model.group) last.rows.push([row, index]);
    else sections.push({ group: row.model.group, rows: [[row, index]] });
  });
  return sections;
}

/** Name, id, description, group and provider name all count as a hit. */
function matchesQuery(
  model: ModelPickerModel,
  provider: ModelPickerProvider,
  query: string,
) {
  return [
    model.name,
    model.id,
    model.description ?? "",
    model.group ?? "",
    provider.name,
  ].some((field) => field.toLowerCase().includes(query));
}

function findModel(
  providers: readonly ModelPickerProvider[],
  modelId: string | undefined,
) {
  if (!modelId) return undefined;
  for (const provider of providers) {
    const model = provider.models.find((item) => item.id === modelId);
    if (model) return { provider, model };
  }
  return undefined;
}

function ProviderGlyph({
  provider,
  className,
}: {
  provider: ModelPickerProvider;
  className?: string;
}) {
  if (provider.icon) {
    return (
      <span
        className={cn(
          "inline-flex size-4 items-center justify-center [&>svg]:size-full",
          className,
        )}
      >
        {provider.icon}
      </span>
    );
  }
  const Icon = PROVIDER_ICONS[provider.id];
  if (Icon) {
    return <Icon className={cn("size-4", className)} />;
  }
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex size-4 items-center justify-center text-[11px] leading-none font-medium",
        className,
      )}
    >
      {provider.name.charAt(0).toUpperCase()}
    </span>
  );
}

function CapabilityChips({
  capabilities,
  labels,
}: {
  capabilities?: readonly ModelCapability[];
  labels: Record<ModelCapability, string>;
}) {
  if (!capabilities?.length) return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-1 ring-1 ring-border/70 ring-inset">
      {capabilities.map((capability, index) => {
        const Icon = CAPABILITY_ICON[capability];
        const label = labels[capability];
        return (
          <Fragment key={capability}>
            {index > 0 && (
              <span
                aria-hidden="true"
                className="h-3 w-px shrink-0 bg-border/70"
              />
            )}
            <Tooltip>
              <TooltipTrigger
                render={<span role="img" aria-label={label} />}
                className={cn(
                  "inline-flex size-4 items-center justify-center opacity-90 transition-opacity hover:opacity-100",
                  EASE,
                  CAPABILITY_ACCENT[capability],
                )}
              >
                <Icon aria-hidden="true" className="size-3" strokeWidth={2} />
              </TooltipTrigger>
              <TooltipContent side="top">{label}</TooltipContent>
            </Tooltip>
          </Fragment>
        );
      })}
    </span>
  );
}

/** A model switcher: providers in a rail on the left, their models on the
 * right, and a search across all of them. */
export function ModelPicker({
  providers,
  value,
  defaultValue,
  onValueChange,
  defaultProviderId,
  onProviderChange,
  onRefresh,
  refreshing = false,
  closeOnSelect = true,
  open,
  defaultOpen = false,
  onOpenChange,
  disabled,
  side = "top",
  align = "start",
  labels: labelOverrides,
  render,
  className,
}: ModelPickerProps) {
  const labels = { ...defaultModelPickerLabels, ...labelOverrides };
  const listId = useId();
  const rails = useMemo(() => providers.filter(hasRail), [providers]);
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const [internalValue, setInternalValue] = useState(defaultValue);
  const selectedId = value ?? internalValue;
  const isOpen = open ?? internalOpen;
  const selected = findModel(providers, selectedId);
  const selectedProviderId = selected?.provider.id;
  const openingProviderId = selectedProviderId ?? defaultProviderId;

  const [activeProviderId, setActiveProviderId] = useState(
    () => openingProviderId ?? rails[0]?.id ?? "",
  );

  const [query, setQuery] = useState("");
  const search = query.trim().toLowerCase();
  const searching = search.length > 0;

  const activeProvider =
    rails.find((provider) => provider.id === activeProviderId) ?? rails[0];
  /** Search spans every provider. Without a query the list stays scoped to
   * the active rail. */
  const rows = useMemo(() => {
    if (searching) {
      return rails.flatMap((provider) =>
        visibleModels(provider)
          .filter((model) => matchesQuery(model, provider, search))
          .map((model) => ({ provider, model })),
      );
    }
    if (!activeProvider) return [];
    return visibleModels(activeProvider).map((model) => ({
      provider: activeProvider,
      model,
    }));
  }, [activeProvider, rails, search, searching]);

  /** Headings only help when the list holds more than one group, or a group
   * named differently from its rail entry. */
  const sections = searching
    ? [
        {
          group: undefined,
          rows: rows.map((row, index) => [row, index] as const),
        },
      ]
    : sectionsOf(rows);
  const showHeadings =
    sections.length > 1 ||
    (sections[0]?.group !== undefined &&
      sections[0].group !== activeProvider?.name);
  const loadingModels = !searching && activeProvider?.loading === true;

  const activeModelIndex = Math.max(
    0,
    rows.findIndex((row) => row.model.id === selectedId),
  );

  const providerRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const modelRefs = useRef<Array<HTMLElement | null>>([]);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const railRef = useRef<HTMLDivElement | null>(null);

  /** Centres the selected provider in the rail when the panel opens. A long
   * rail scrolls, and the selected provider could sit below the fold.
   *
   * Keyed on the selected provider rather than the active tab so clicking
   * through the rail never moves it under the pointer. The double frame waits
   * for the portalled popup to get its height; before that any scroll clamps
   * to zero. */
  useEffect(() => {
    if (!isOpen || searching) return;
    const index = rails.findIndex(
      (provider) => provider.id === openingProviderId,
    );
    if (index < 0) return;
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => {
        const button = providerRefs.current[index];
        const rail = railRef.current;
        if (!button || !rail) return;
        if (rail.scrollHeight <= rail.clientHeight) return;
        const offset =
          button.offsetTop - (rail.clientHeight - button.offsetHeight) / 2;
        rail.scrollTop = Math.max(0, offset);
      });
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [isOpen, rails, searching, openingProviderId]);

  function changeOpen(next: boolean) {
    setInternalOpen(next);
    onOpenChange?.(next);
    setQuery("");
    if (next && openingProviderId) setActiveProviderId(openingProviderId);
  }

  function selectModel(modelId: string, providerId: string) {
    setInternalValue(modelId);
    onValueChange?.(modelId, providerId);
    if (closeOnSelect) changeOpen(false);
  }

  function focusProvider(index: number) {
    const next = (index + rails.length) % rails.length;
    providerRefs.current[next]?.focus();
  }

  function focusModel(index: number) {
    if (rows.length === 0) return;
    const next = (index + rows.length) % rows.length;
    modelRefs.current[next]?.focus();
  }

  function onSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusModel(0);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const first = rows[0];
      if (first) selectModel(first.model.id, first.provider.id);
    } else if (event.key === "Escape" && query) {
      event.preventDefault();
      event.stopPropagation();
      setQuery("");
    }
  }

  function onRailKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusProvider(index + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      focusProvider(index - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      focusProvider(0);
    } else if (event.key === "End") {
      event.preventDefault();
      focusProvider(rails.length - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      focusModel(0);
    }
  }

  function onListKeyDown(event: KeyboardEvent<HTMLElement>, index: number) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusModel(index + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      focusModel(index - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      focusModel(0);
    } else if (event.key === "End") {
      event.preventDefault();
      focusModel(rows.length - 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      const railIndex = rails.findIndex(
        (provider) => provider.id === activeProvider?.id,
      );
      providerRefs.current[railIndex]?.focus();
    }
  }

  const triggerLabel = selected?.model.name ?? labels.placeholder;

  return (
    <TooltipProvider delay={250}>
      <PopoverPrimitive.Root
        open={isOpen}
        onOpenChange={(next) => changeOpen(next)}
      >
        <PopoverPrimitive.Trigger
          disabled={disabled}
          aria-label={triggerLabel}
          aria-haspopup="listbox"
          render={render}
          className={
            render
              ? className
              : cn(
                  "inline-flex h-9 max-w-full cursor-pointer touch-manipulation items-center gap-2 rounded-full bg-background px-3 text-sm font-medium text-foreground ring-1 ring-border/80 transition-[background-color,box-shadow,transform] ring-inset hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 data-popup-open:bg-muted/70 motion-reduce:active:scale-100",
                  EASE,
                  className,
                )
          }
        >
          {selected && <ProviderGlyph provider={selected.provider} />}
          <span className="min-w-0 truncate" translate="no">
            {triggerLabel}
          </span>
          <ChevronDownIcon
            aria-hidden="true"
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground transition-transform",
              EASE,
              isOpen && "rotate-180",
            )}
          />
        </PopoverPrimitive.Trigger>
        <PopoverPrimitive.Portal>
          <PopoverPrimitive.Positioner
            side={side}
            align={align}
            sideOffset={8}
            // Pinned to `side`. Flipping made the panel open above the
            // trigger at one scroll position and below it at the next.
            collisionAvoidance={{ side: "none", align: "shift" }}
            className="isolate z-50"
          >
            <PopoverPrimitive.Popup
              initialFocus={searchRef}
              className="flex max-h-[calc(100dvh-2rem)] w-[min(26rem,calc(100vw-1.5rem))] origin-(--transform-origin) flex-col overflow-hidden overscroll-contain rounded-2xl bg-popover text-sm text-popover-foreground shadow-lg ring-1 ring-foreground/5 duration-100 outline-none data-[side=bottom]:slide-in-from-top-2 data-[side=top]:slide-in-from-bottom-2 dark:ring-foreground/10 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
            >
              {rails.length === 0 || !activeProvider ? (
                <p className="px-4 py-6 text-muted-foreground">
                  {labels.noModels}
                </p>
              ) : (
                <div className="flex min-h-52 min-w-0 bg-muted">
                  {/* The rail scroller is out of flow so a long provider list
                      cannot stretch the row: in flow it grows to its natural
                      height and pushes the panel off screen instead of
                      scrolling. Out of flow, the model column sets the
                      height and the rail scrolls inside it. */}
                  <div className="relative w-12 shrink-0 sm:w-14">
                    <div
                      role="tablist"
                      aria-label={labels.providers}
                      aria-orientation="vertical"
                      ref={railRef}
                      className={cn(
                        "absolute inset-0 flex flex-col items-center gap-1.5 overflow-y-auto overscroll-contain p-1.5",
                        HIDDEN_SCROLLBAR,
                      )}
                    >
                      {rails.map((provider, index) => {
                        const selectedRail = provider.id === activeProvider.id;
                        return (
                          <Tooltip key={provider.id}>
                            <TooltipTrigger
                              render={
                                <button
                                  type="button"
                                  role="tab"
                                  ref={(node) => {
                                    providerRefs.current[index] = node;
                                  }}
                                />
                              }
                              id={`${listId}-tab-${provider.id}`}
                              aria-label={provider.name}
                              aria-selected={selectedRail}
                              aria-controls={listId}
                              tabIndex={selectedRail ? 0 : -1}
                              onClick={() => {
                                setQuery("");
                                setActiveProviderId(provider.id);
                                onProviderChange?.(provider.id);
                              }}
                              onKeyDown={(event) => onRailKeyDown(event, index)}
                              className={cn(
                                "inline-flex size-9 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-xl text-muted-foreground transition-[background-color,color,box-shadow] hover:bg-popover/70 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:size-11",
                                EASE,
                                selectedRail &&
                                  !searching &&
                                  "bg-popover text-foreground ring-1 ring-border/60 ring-inset",
                              )}
                            >
                              <ProviderGlyph provider={provider} />
                            </TooltipTrigger>
                            <TooltipContent side="right" translate="no">
                              {provider.name}
                            </TooltipContent>
                          </Tooltip>
                        );
                      })}
                    </div>
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex shrink-0 items-center gap-2 px-3 py-2">
                      <SearchIcon
                        aria-hidden="true"
                        className="size-3.5 shrink-0 text-muted-foreground"
                      />
                      <input
                        ref={searchRef}
                        type="text"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        onKeyDown={onSearchKeyDown}
                        placeholder={labels.search}
                        aria-label={labels.search}
                        aria-controls={listId}
                        autoComplete="off"
                        spellCheck={false}
                        className="h-6 w-full min-w-0 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none"
                      />
                      {query && (
                        <button
                          type="button"
                          aria-label={labels.clearSearch}
                          onClick={() => {
                            setQuery("");
                            searchRef.current?.focus();
                          }}
                          className={cn(
                            "inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-popover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                            EASE,
                          )}
                        >
                          <XIcon aria-hidden="true" className="size-3" />
                        </button>
                      )}
                      {onRefresh && (
                        <Tooltip>
                          <TooltipTrigger
                            render={<button type="button" />}
                            aria-label={labels.refresh}
                            disabled={refreshing}
                            onClick={onRefresh}
                            className={cn(
                              "inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-popover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-default disabled:hover:bg-transparent",
                              EASE,
                            )}
                          >
                            <RefreshCwIcon
                              aria-hidden="true"
                              className={cn(
                                "size-3.5",
                                refreshing && "animate-spin",
                              )}
                            />
                          </TooltipTrigger>
                          <TooltipContent side="top">
                            {labels.refresh}
                          </TooltipContent>
                        </Tooltip>
                      )}
                    </div>
                    <div
                      key={searching ? "search" : activeProvider.id}
                      className="flex min-w-0 flex-1 flex-col rounded-tl-xl bg-popover p-2 motion-safe:animate-in motion-safe:duration-300 motion-safe:fade-in-0"
                    >
                      <p
                        className="px-2.5 pt-1 pb-1.5 font-mono text-[11px] text-muted-foreground"
                        translate="no"
                      >
                        {searching
                          ? labels.results(rows.length)
                          : activeProvider.name}
                      </p>
                      <div
                        role="listbox"
                        id={listId}
                        aria-label={
                          searching
                            ? labels.results(rows.length)
                            : activeProvider.name
                        }
                        className={cn(
                          "-mr-1 flex h-[min(16rem,42dvh)] min-w-0 flex-col gap-0.5 overflow-y-auto overscroll-contain pr-1",
                          THIN_SCROLLBAR,
                        )}
                      >
                        {loadingModels && (
                          <p
                            role="presentation"
                            className="my-auto flex items-center justify-center gap-2 px-2.5 py-6 text-[11px] text-muted-foreground"
                          >
                            <Spinner className="size-3.5" aria-hidden="true" />
                            {labels.loading}
                          </p>
                        )}
                        {!loadingModels && rows.length === 0 && (
                          <p
                            role="presentation"
                            className="my-auto px-2.5 py-6 text-center text-[11px] text-muted-foreground"
                          >
                            {searching
                              ? labels.noMatches(query.trim())
                              : labels.noModels}
                          </p>
                        )}
                        {sections.map(({ group, rows: sectionRows }) => (
                          <div
                            key={group ?? ""}
                            className="flex flex-col gap-0.5"
                          >
                            {showHeadings && group && (
                              <p
                                role="presentation"
                                className="px-2.5 pt-2 pb-1 text-[11px] font-medium text-muted-foreground"
                                translate="no"
                              >
                                {group}
                              </p>
                            )}
                            {sectionRows.map(([{ provider, model }, index]) => {
                              const isSelected = model.id === selectedId;
                              const detail = searching
                                ? [model.group, model.description]
                                    .filter(Boolean)
                                    .join(" · ")
                                : model.description;
                              return (
                                <div
                                  key={`${provider.id}:${model.id}`}
                                  role="option"
                                  aria-selected={isSelected}
                                  tabIndex={index === activeModelIndex ? 0 : -1}
                                  ref={(node) => {
                                    modelRefs.current[index] = node;
                                  }}
                                  onClick={() =>
                                    selectModel(model.id, provider.id)
                                  }
                                  onKeyDown={(event) => {
                                    if (
                                      event.key === "Enter" ||
                                      event.key === " "
                                    ) {
                                      event.preventDefault();
                                      selectModel(model.id, provider.id);
                                      return;
                                    }
                                    onListKeyDown(event, index);
                                  }}
                                  className={cn(
                                    "flex min-h-11 w-full min-w-0 cursor-pointer touch-manipulation items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-[background-color] outline-none hover:bg-muted focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
                                    EASE,
                                    isSelected && "bg-muted",
                                  )}
                                >
                                  {searching && (
                                    <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full ring-1 ring-border/60 ring-inset">
                                      <ProviderGlyph provider={provider} />
                                    </span>
                                  )}
                                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                                    <span className="flex w-full min-w-0 items-center gap-1.5">
                                      <span
                                        className="min-w-0 truncate text-sm font-medium"
                                        translate="no"
                                      >
                                        {model.name}
                                      </span>
                                      {isSelected && (
                                        <CheckIcon
                                          aria-hidden="true"
                                          className="size-3.5 shrink-0 text-foreground"
                                        />
                                      )}
                                    </span>
                                    {detail && (
                                      <span className="w-full truncate text-[11px] leading-snug text-muted-foreground">
                                        {detail}
                                      </span>
                                    )}
                                  </span>
                                  <CapabilityChips
                                    capabilities={model.capabilities}
                                    labels={labels.capabilities}
                                  />
                                </div>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </PopoverPrimitive.Popup>
          </PopoverPrimitive.Positioner>
        </PopoverPrimitive.Portal>
      </PopoverPrimitive.Root>
    </TooltipProvider>
  );
}
