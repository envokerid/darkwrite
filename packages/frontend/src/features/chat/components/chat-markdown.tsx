import type { TextUIPart } from "ai";
import type React from "react";
import { createContext, useContext, useMemo } from "react";
import { type Components, type ExtraProps, Streamdown } from "streamdown";
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockTitle,
} from "@/components/ai-elements/code-block";
import { useHighlightedCode } from "@/components/ai-elements/hooks/use-highlighted-code";
import { cn } from "@/lib/utils";
import { ChatCitation, type ChatCitationSource } from "./chat-sources";

export type ChatTextCitation = NonNullable<TextUIPart["citations"]>[number];

/** Pages the text cites, by URL, for the links in it. */
const CitationsContext = createContext<Map<string, ChatCitationSource>>(
  new Map(),
);

const SAFE_LINK = /^(https?:|mailto:)/i;

/** Keeps only web and mail links. Agent output can carry prompt-injected
 * links, and other schemes (file:, javascript:, app protocols) must not be
 * clickable. Everything else, including images, is dropped. */
const urlTransform = (url: string, key: string) =>
  key === "href" && SAFE_LINK.test(url.trim()) ? url : null;

function MarkdownLink({
  href,
  children,
  node: _node,
  ...props
}: React.ComponentProps<"a"> & ExtraProps) {
  const cited = useContext(CitationsContext);
  if (!href) return <span>{children}</span>;
  const source = cited.get(href);
  // target=_blank routes the click to the main process window-open handler,
  // which opens it in the system browser instead of navigating the app.
  const link = (
    <a
      {...props}
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      className="text-primary-text underline underline-offset-2"
    >
      {children}
    </a>
  );
  if (!source) return link;
  return (
    <>
      {link} <ChatCitation source={source} />
    </>
  );
}

function MarkdownCodeBlock({
  code,
  language,
}: {
  code: string;
  language: string;
}) {
  const highlighted = useHighlightedCode(code, language);
  return (
    <CodeBlock size="sm" className="my-2">
      <CodeBlockHeader>
        <CodeBlockTitle>{language || "text"}</CodeBlockTitle>
        <CodeBlockActions>
          <CodeBlockCopyButton value={code} />
        </CodeBlockActions>
      </CodeBlockHeader>
      <CodeBlockContent>{highlighted ?? code}</CodeBlockContent>
    </CodeBlock>
  );
}

const LANGUAGE = /language-([\w-]+)/;

function MarkdownCode({
  className,
  children,
  node: _node,
  ...props
}: React.ComponentProps<"code"> & ExtraProps & { "data-block"?: unknown }) {
  // Streamdown marks fenced code with `data-block`; anything else is inline.
  if (!("data-block" in props))
    return (
      <code className="rounded bg-muted px-1 py-0.5 font-mono text-[0.9em]">
        {children}
      </code>
    );
  const language = LANGUAGE.exec(className ?? "")?.[1] ?? "";
  return (
    <MarkdownCodeBlock
      code={String(children ?? "").replace(/\n$/, "")}
      language={language}
    />
  );
}

const components: Components = {
  a: MarkdownLink,
  code: MarkdownCode,
  img: () => null,
};

export function ChatMarkdown({
  children,
  isStreaming = false,
  className,
  citations,
}: {
  children: string;
  isStreaming?: boolean;
  className?: string;
  /** References the agent's text makes to pages it read. Links to them get
   * an inline citation. */
  citations?: ChatTextCitation[];
}) {
  const cited = useMemo(() => {
    const byUrl = new Map<string, ChatCitationSource>();
    for (const citation of citations ?? [])
      if (citation.source.sourceType === "url")
        byUrl.set(citation.source.url, {
          url: citation.source.url,
          title: citation.source.title,
          excerpt: citation.citedText,
        });
    return byUrl;
  }, [citations]);
  return (
    <CitationsContext.Provider value={cited}>
      <Streamdown
        className={cn(
          "prose prose-sm dark:prose-invert max-w-none text-foreground prose-headings:text-foreground prose-strong:text-foreground prose-code:before:content-none prose-code:after:content-none prose-pre:bg-transparent prose-pre:p-0",
          className,
        )}
        mode={isStreaming ? "streaming" : "static"}
        isAnimating={isStreaming}
        controls={false}
        skipHtml
        urlTransform={urlTransform}
        components={components}
      >
        {children}
      </Streamdown>
    </CitationsContext.Provider>
  );
}
