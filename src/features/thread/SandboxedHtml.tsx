import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { keys } from "../../api/keys";
import { usePatchSettings, useSettings } from "../../api/queries/settings";
import type { Settings } from "../../api/types";
import { t } from "../../lib/i18n";
import { FRAME_SANDBOX, frameDocument, hasRemoteImages, sanitize } from "../../lib/messageHtml";

type Props = {
  /** HTML from a sender (or a draft): untrusted, sanitised here and shown only in the frame. */
  html: string;
  /** Accessible name of the frame. */
  title: string;
  /** Address of the sender; empty when unknown (images are then shown only here, on request). */
  sender: string;
  /** Class of an element wrapped around the HTML inside the frame (style sheets scoped to it). */
  wrapClass?: string;
  /**
   * A block of the editor: the frame leaves the tab order, a click in it calls onSelect instead
   * of following a link (it can still be scrolled).
   */
  onSelect?: () => void;
};

/**
 * HTML in a sandboxed iframe with automatic height, on the light paper of a message. External
 * images are blocked unless the sender is on settings.trustedImageSenders; showing them adds the
 * sender to the list. Used for the messages of a thread and the quotes of the compose editor.
 */
export function SandboxedHtml({ html, title, sender, wrapClass, onSelect }: Props) {
  const qc = useQueryClient();
  const settings = useSettings();
  const patchSettings = usePatchSettings();
  const from = sender.trim().toLowerCase();
  const trusted = from !== "" && (settings?.trustedImageSenders ?? []).includes(from);
  const [revealed, setRevealed] = useState(false);
  const showImages = revealed || trusted;
  const revealImages = () => {
    setRevealed(true);
    if (!from || trusted) return;
    // The PATCH replaces the whole list: start from the cache, which the optimistic update of an
    // earlier click (another message) has already changed.
    const list =
      qc.getQueryData<Settings>(keys.settings)?.trustedImageSenders ??
      settings?.trustedImageSenders ??
      [];
    if (!list.includes(from)) patchSettings.mutate({ trustedImageSenders: [...list, from] });
  };
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(0);

  // Wrapped before sanitising: the quote's style sheets are scoped to this class, so the frame
  // needs an ancestor that carries it.
  const body = useMemo(
    () => sanitize(wrapClass ? `<div class="${wrapClass}">${html}</div>` : html),
    [html, wrapClass],
  );
  const remoteImages = useMemo(() => hasRemoteImages(body), [body]);
  const srcDoc = useMemo(() => frameDocument(body, showImages), [body, showImages]);

  const select = useRef(onSelect);
  useEffect(() => {
    select.current = onSelect;
  });
  const observer = useRef<ResizeObserver | null>(null);
  const onLoad = useCallback(() => {
    const el = frame.current;
    const doc = el?.contentDocument;
    if (!el || !doc?.documentElement) return;
    // A frame that is not laid out (a collapsed quote) would measure its text one letter wide.
    const measure = () => {
      if (el.clientWidth > 0) setHeight(doc.documentElement.scrollHeight);
    };
    measure();
    // Listeners of the app on the frame's document (same origin); the frame runs no script.
    if (select.current) {
      // The focus stays with the editor, so that Delete and the arrow keys act on the block.
      doc.addEventListener("mousedown", (e) => {
        e.preventDefault();
        select.current?.();
      });
      doc.addEventListener("click", (e) => e.preventDefault());
    }
    observer.current?.disconnect();
    if (typeof ResizeObserver !== "undefined") {
      observer.current = new ResizeObserver(measure);
      observer.current.observe(doc.documentElement);
      observer.current.observe(el);
    }
  }, []);
  useEffect(() => () => observer.current?.disconnect(), []);

  return (
    <div>
      {remoteImages && !showImages && (
        <p className="mb-2 flex items-center gap-2 text-ink-muted">
          {t.imagesBlocked}
          <button type="button" className="font-medium text-primary" onClick={revealImages}>
            {t.showImages}
          </button>
        </p>
      )}
      {/* The light paper of the message (--color-paper); padded only where the panel is not
          white (dark theme), so the default theme shows the frame edge to edge as before. */}
      <div className="rounded-lg bg-paper p-[var(--paper-pad,0px)]">
        <iframe
          ref={frame}
          title={title}
          sandbox={FRAME_SANDBOX}
          srcDoc={srcDoc}
          onLoad={onLoad}
          tabIndex={onSelect ? -1 : undefined}
          className="block w-full border-0"
          style={{ height: Math.max(height, 40) }}
        />
      </div>
    </div>
  );
}
