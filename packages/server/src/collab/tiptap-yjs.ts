import * as Y from "yjs";

/** The fragment of a note's Y document that the editor binds to. It matches
 * the `field` option of TipTap's Collaboration extension. */
export const CONTENT_FIELD = "default";

/** A node of TipTap's JSON document format. */
export interface TiptapJSON {
  type?: string;
  attrs?: Record<string, unknown>;
  content?: TiptapJSON[];
  text?: string;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
}

/** Marks that may overlap themselves get a hash suffix in Yjs. */
const HASHED_MARK = /(.*)(--[a-zA-Z0-9+/=]{8})$/;
const markName = (attribute: string) =>
  HASHED_MARK.exec(attribute)?.[1] ?? attribute;

const textType = (nodes: TiptapJSON[]) => {
  const text = new Y.XmlText();
  text.applyDelta(
    nodes.map((node) => ({
      insert: node.text ?? "",
      attributes: Object.fromEntries(
        (node.marks ?? []).map((mark) => [mark.type, mark.attrs ?? {}]),
      ),
    })),
  );
  return text;
};

/** Groups runs of text nodes the way the editor stores them: one XmlText per
 * run, with marks as formatting attributes. */
const childTypes = (nodes: TiptapJSON[]) => {
  const types: (Y.XmlElement | Y.XmlText)[] = [];
  let run: TiptapJSON[] = [];
  const flush = () => {
    if (run.length > 0) types.push(textType(run));
    run = [];
  };
  for (const node of nodes) {
    if (node.type === "text") {
      if (node.text) run.push(node);
      continue;
    }
    flush();
    if (node.type) types.push(elementType(node.type, node));
  }
  flush();
  return types;
};

const elementType = (type: string, node: TiptapJSON) => {
  const element = new Y.XmlElement(type);
  for (const [key, value] of Object.entries(node.attrs ?? {}))
    if (value !== null && value !== undefined && key !== "ychange")
      element.setAttribute(key, value as string);
  element.insert(0, childTypes(node.content ?? []));
  return element;
};

/** Replaces everything in `fragment` with the given TipTap document. Works
 * without the editor's schema, so unknown nodes pass through unchanged. */
export function writeTiptapJSON(fragment: Y.XmlFragment, doc: TiptapJSON) {
  fragment.delete(0, fragment.length);
  fragment.insert(0, childTypes(doc.content ?? []));
}

const textNodes = (text: Y.XmlText): TiptapJSON[] =>
  text
    .toDelta()
    .flatMap(
      (delta: {
        insert: unknown;
        attributes?: Record<string, Record<string, unknown>>;
      }) => {
        if (typeof delta.insert !== "string" || delta.insert === "") return [];
        const marks = Object.entries(delta.attributes ?? {}).map(
          ([name, attrs]) =>
            attrs && Object.keys(attrs).length > 0
              ? { type: markName(name), attrs }
              : { type: markName(name) },
        );
        return [
          marks.length > 0
            ? { type: "text", text: delta.insert, marks }
            : { type: "text", text: delta.insert },
        ];
      },
    );

const nodesOf = (parent: Y.XmlFragment | Y.XmlElement): TiptapJSON[] =>
  parent.toArray().flatMap((child) => {
    if (child instanceof Y.XmlText) return textNodes(child);
    if (!(child instanceof Y.XmlElement)) return [];
    const attrs = child.getAttributes();
    const content = nodesOf(child);
    const node: TiptapJSON = { type: child.nodeName };
    if (Object.keys(attrs).length > 0) node.attrs = attrs;
    if (content.length > 0) node.content = content;
    return [node];
  });

/** Reads `fragment` back as a TipTap document. */
export const readTiptapJSON = (fragment: Y.XmlFragment): TiptapJSON => ({
  type: "doc",
  content: nodesOf(fragment),
});
