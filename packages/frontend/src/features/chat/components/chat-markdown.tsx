import { ServerHttpPath } from "@darkwrite/common";
import type { TextUIPart } from "ai";
import type React from "react";
import { createContext, useContext, useMemo } from "react";
import {
  type Components,
  defaultRemarkPlugins,
  type ExtraProps,
  Streamdown,
} from "streamdown";
import { DarkwriteAPIClient } from "@/api/api-client";
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockTitle,
} from "@/components/ai-elements/code-block";
import { useHighlightedCode } from "@/components/ai-elements/hooks/use-highlighted-code";
import { EmbedVideo } from "@/components/video/embed-video";
import { resolveServerVideoSource } from "@/components/video/video-source";
import { cn } from "@/lib/utils";
import { ChatCitation, type ChatCitationSource } from "./chat-sources";

export type ChatTextCitation = NonNullable<TextUIPart["citations"]>[number];

/** Pages the text cites, by URL, for the links in it. */
const CitationsContext = createContext<Map<string, ChatCitationSource>>(
  new Map(),
);

const SAFE_LINK = /^(https?:|mailto:)/i;

/** A file stored on this server, such as an image an agent generated. */
const EMBED_SRC = /^embed:\/\/([A-Za-z0-9-]{1,64})$/;
const EMBED_PATH = new RegExp(
  `^${ServerHttpPath.EMBED_FILE}([A-Za-z0-9-]{1,64})$`,
);

/** The embed an image URL points at, if it is exactly this server's URL
 * for one. */
const serverEmbedId = (url: string) => {
  if (!URL.canParse(url)) return null;
  const id = EMBED_PATH.exec(new URL(url).pathname)?.[1];
  return id && DarkwriteAPIClient.server.embedUrl(id) === url ? id : null;
};

type MarkdownNode = { type: string; url?: string; children?: MarkdownNode[] };

const pointEmbedsAtServer = (node: MarkdownNode) => {
  const id = node.type === "image" && node.url && EMBED_SRC.exec(node.url);
  if (id) node.url = DarkwriteAPIClient.server.embedUrl(id[1]);
  node.children?.forEach(pointEmbedsAtServer);
};

/** Turns `embed://id` images into this server's file URLs while the
 * markdown is parsed. The sanitizer later drops any `src` that is not
 * http(s), so this cannot wait until rendering. */
const remarkServerEmbeds = () => pointEmbedsAtServer;

const remarkPlugins = [
  ...Object.values(defaultRemarkPlugins),
  remarkServerEmbeds,
];

/** Keeps only web and mail links, and images of files on this server.
 * Agent output can carry prompt-injected URLs: other link schemes (file:,
 * javascript:, app protocols) must not be clickable, and an outside image
 * would leak data to its server just by loading. Everything else is
 * dropped. */
const urlTransform = (url: string, key: string) => {
  const value = url.trim();
  if (key === "href") return SAFE_LINK.test(value) ? value : null;
  if (key === "src") return serverEmbedId(value) ? value : null;
  return null;
};

/** An image or video the agent stored on this server. Videos are written
 * as `![video](embed://id)`, as in notes. */
function MarkdownEmbed({ src, alt }: React.ComponentProps<"img"> & ExtraProps) {
  const id = typeof src === "string" ? serverEmbedId(src) : null;
  if (!id || typeof src !== "string") return null;
  if (alt === "video")
    return (
      <EmbedVideo
        embedId={id}
        resolve={resolveServerVideoSource}
        className="not-prose my-2 max-w-xl"
      />
    );
  return (
    <img
      src={src}
      alt={alt ?? ""}
      loading="lazy"
      className="my-2 block max-h-96 max-w-full rounded-md border"
    />
  );
}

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

/** A paragraph holding only media becomes a block, since the video player
 * cannot sit inside a `<p>`. */
function MarkdownParagraph({
  node,
  children,
  ...props
}: React.ComponentProps<"p"> & ExtraProps) {
  const onlyMedia =
    !!node &&
    node.children.some((c) => c.type === "element" && c.tagName === "img") &&
    node.children.every(
      (c) =>
        (c.type === "element" && c.tagName === "img") ||
        (c.type === "text" && c.value.trim() === ""),
    );
  if (onlyMedia) return <div {...props}>{children}</div>;
  return <p {...props}>{children}</p>;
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
  img: MarkdownEmbed,
  p: MarkdownParagraph,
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
        remarkPlugins={remarkPlugins}
        components={components}
      >
        {children}
      </Streamdown>
    </CitationsContext.Provider>
  );
}
