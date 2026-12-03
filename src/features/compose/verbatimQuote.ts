import { Node, type Editor } from "@tiptap/core";
import { DOMSerializer } from "@tiptap/pm/model";

/**
 * Class of the element the server wraps around the quote of an HTML original in the prefill of
 * a reply (a blockquote) or forward (a div), like Gmail's gmail_quote.
 */
export const QUOTE_CLASS = "silo_quote";

/**
 * A document without a browsing context: HTML of a quote put into its elements loads nothing and
 * runs nothing. The editor serialises into it (editorHtml), never into the app's document.
 */
const inert = document.implementation.createHTMLDocument("");

type QuoteAttrs = { tag: string; style: string | null; html: string };

/** The quote as HTML: its element with the class, the server's style and the quoted HTML. */
function quoteElement({ tag, style, html }: QuoteAttrs): HTMLElement {
  const el = inert.createElement(tag === "div" ? "div" : "blockquote");
  el.className = QUOTE_CLASS;
  if (style) el.setAttribute("style", style);
  el.innerHTML = html;
  return el;
}

/**
 * The quote of an HTML original as one opaque block (plan 6.1): TipTap's schema has no tables,
 * styles or colours, so parsing the quote into it would flatten the original. The node keeps the
 * quoted HTML as a string and writes it back unchanged; its inside cannot be edited, only the
 * whole block selected and deleted. The quote is recognised by QUOTE_CLASS, so it round-trips
 * through HTML (a draft reopened without its JSON) as well as through JSON.
 *
 * The HTML is untrusted (a draft can come from anywhere). This node view only shows an empty
 * block; the compose editor shows the HTML in a sandboxed frame (Editor.tsx). Serialise with
 * editorHtml, not editor.getHTML(), which builds the HTML in the app's own document.
 */
export const VerbatimQuote = Node.create({
  name: "verbatimQuote",
  group: "block",
  atom: true,
  selectable: true,
  draggable: false,
  addAttributes() {
    return {
      tag: {
        default: "blockquote",
        rendered: false,
        parseHTML: (el: HTMLElement) => (el.tagName === "DIV" ? "div" : "blockquote"),
      },
      style: {
        default: null,
        rendered: false,
        parseHTML: (el: HTMLElement) => el.getAttribute("style"),
      },
      html: { default: "", rendered: false, parseHTML: (el: HTMLElement) => el.innerHTML },
    };
  },
  parseHTML: () => [
    // Before StarterKit's blockquote (priority 50).
    { tag: `blockquote.${QUOTE_CLASS}`, priority: 60 },
    { tag: `div.${QUOTE_CLASS}`, priority: 60 },
  ],
  renderHTML: ({ node }) => quoteElement(node.attrs as QuoteAttrs),
  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement(node.attrs.tag === "div" ? "div" : "blockquote");
      dom.className = QUOTE_CLASS;
      return { dom };
    };
  },
});

/**
 * HTML of the editor's content, like editor.getHTML() but serialised into an inert document: the
 * HTML of a quote never becomes an element of the app's document (no image loads, no handlers).
 */
export function editorHtml(editor: Editor): string {
  const fragment = DOMSerializer.fromSchema(editor.schema).serializeFragment(
    editor.state.doc.content,
    { document: inert },
  );
  const container = inert.createElement("div");
  container.appendChild(fragment);
  return container.innerHTML;
}
