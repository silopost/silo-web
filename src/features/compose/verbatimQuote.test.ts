import { Editor, type Extensions } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import { NodeSelection } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import { afterEach, expect, it } from "vitest";
import type { UploadInfo } from "../../api/types";
import { refersToCid, toEditorHtml, toServerHtml } from "../../lib/inlineImages";
import { CollapsedQuote } from "./collapsedQuote";
import { VerbatimQuote, editorHtml } from "./verbatimQuote";

let editor: Editor | null = null;
afterEach(() => {
  editor?.destroy();
  editor = null;
});

const make = (content: unknown, extensions: Extensions = [StarterKit, Image, VerbatimQuote]) => {
  editor = new Editor({
    element: document.createElement("div"),
    extensions,
    content: content as string,
  });
  return editor;
};

// A transactional mail as the server quotes it: a table layout written on one line, a scoped
// style sheet, inline styles, colours and a cid: picture.
const ORIGINAL =
  "<style>.silo_quote td{font-family:Arial}</style>" +
  '<table width="600" style="background:#f4f4f4"><tbody><tr>' +
  '<td style="color:#333">Order <b>#12</b> <span style="color:#e4572e">shipped</span></td>' +
  '<td><img src="cid:logo@x" alt="Logo" width="80"></td></tr>' +
  '<tr><td colspan="2"><font color="#888">Thanks</font><br>Shop</td></tr></tbody></table>';
const HEADER = "<p></p><p>On Wed, 2 Dec 2026 at 00:00, Shop wrote:</p>";
const STYLE = "margin:0 0 0 .8ex;border-left:1px solid #ccc;padding-left:1ex";
const REPLY = `${HEADER}<blockquote class="silo_quote" style="${STYLE}">${ORIGINAL}</blockquote>`;
const FORWARD =
  "<p></p><p>---------- Forwarded message ---------<br>From: Shop</p>" +
  `<div class="silo_quote">${ORIGINAL}</div>`;

it("without the verbatim node the editor flattens a table-layout quote (the reported bug)", () => {
  const e = make(REPLY, [StarterKit, Image]);
  expect(e.getHTML()).not.toContain("<table");
  expect(e.getHTML()).toContain("<blockquote><p>Order <strong>#12</strong> shipped</p>");
});

it("keeps the quote of a reply unchanged through HTML", () => {
  const e = make(REPLY);
  expect(e.state.doc.child(2).type.name).toBe("verbatimQuote");
  expect(editorHtml(e)).toBe(REPLY);
  // A draft reopened from its HTML only: the same again.
  expect(editorHtml(make(editorHtml(e)))).toBe(REPLY);
});

it("keeps the quote unchanged through the editor's JSON", () => {
  const json = make(REPLY).getJSON();
  expect(JSON.parse(JSON.stringify(json)).content[2]).toEqual({
    type: "verbatimQuote",
    attrs: { tag: "blockquote", style: STYLE, html: ORIGINAL },
  });
  expect(editorHtml(make(json))).toBe(REPLY);
});

it("keeps the quote of a forward, a div, unchanged", () => {
  const e = make(FORWARD);
  expect(editorHtml(e)).toBe(FORWARD);
  expect(editorHtml(make(e.getJSON()))).toBe(FORWARD);
});

it("leaves the quote of a text original an editable blockquote", () => {
  const plain = `${HEADER}<blockquote><p>Plain line</p></blockquote>`;
  const e = make(plain);
  expect(e.state.doc.child(2).type.name).toBe("blockquote");
  expect(editorHtml(e)).toBe(plain);
});

it("shows only an empty block outside the compose editor, never the quoted HTML itself", () => {
  const e = make(REPLY);
  const block = e.view.dom.querySelector("blockquote.silo_quote")!;
  expect(block).not.toBeNull();
  expect(block.innerHTML).toBe("");
  expect(e.view.dom.querySelector("table, img")).toBeNull();
});

it("can be typed above and deleted as a whole", () => {
  const e = make(REPLY);
  e.commands.insertContentAt(1, "Thanks!");
  let at = -1;
  e.state.doc.forEach((n, pos) => {
    if (n.type.name === "verbatimQuote") at = pos;
  });
  e.view.dispatch(e.state.tr.setSelection(NodeSelection.create(e.state.doc, at)));
  e.commands.deleteSelection();
  expect(editorHtml(e)).toBe(
    "<p>Thanks!</p><p>On Wed, 2 Dec 2026 at 00:00, Shop wrote:</p><p></p>",
  );
});

it("cid: pictures of the quote are shown through their upload, referenced, and sent as cid:", () => {
  const logo = { id: "u_logo", cid: "logo@x", inline: true } as UploadInfo;
  const editorForm = toEditorHtml(REPLY, [logo]);
  const e = make(editorForm);
  const html = editorHtml(e);
  expect(html).toContain(
    'src="/api/v1/attachments/u_logo?inline=1" alt="Logo" width="80" data-cid="logo@x"',
  );
  expect(refersToCid(html, "logo@x")).toBe(true);
  // What is saved and sent is the server's HTML again.
  expect(toServerHtml(html)).toBe(REPLY);
  // Reopened from the JSON saved with the draft: the same.
  expect(toServerHtml(editorHtml(make(e.getJSON())))).toBe(REPLY);
  // Deleting the quote releases the picture.
  e.view.dispatch(
    e.state.tr.setSelection(
      NodeSelection.create(
        e.state.doc,
        e.state.doc.child(0).nodeSize + e.state.doc.child(1).nodeSize,
      ),
    ),
  );
  e.commands.deleteSelection();
  expect(refersToCid(editorHtml(e), "logo@x")).toBe(false);
});

it("collapses with the reply behind the toggle; a forward stays open", () => {
  const e = make(REPLY, [StarterKit, Image, VerbatimQuote, CollapsedQuote]);
  const hidden = e.view.dom.querySelectorAll(".quote-collapsed");
  expect(Array.from(hidden).map((n) => n.className)).toEqual([
    "quote-collapsed",
    "silo_quote quote-collapsed",
  ]);
  expect(editorHtml(e)).toBe(REPLY);
  const fwd = make(FORWARD, [StarterKit, Image, VerbatimQuote, CollapsedQuote]);
  expect(fwd.view.dom.querySelector(".quote-collapsed")).toBeNull();
});
