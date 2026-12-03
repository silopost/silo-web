import { useQuery } from "@tanstack/react-query";
import { messageHtmlQuery } from "../../api/queries/messageHtml";
import { t } from "../../lib/i18n";
import { SandboxedHtml } from "./SandboxedHtml";

/**
 * HTML of one message in a sandboxed iframe with automatic height (SandboxedHtml). External
 * images are blocked unless the sender is on settings.trustedImageSenders; showing them adds the
 * sender to the list.
 */
export function MessageHtmlFrame({
  messageId,
  subject,
  sender,
}: {
  messageId: string;
  subject: string;
  /** Address of the sender; empty when the message has none (images are then shown only here). */
  sender: string;
}) {
  const html = useQuery(messageHtmlQuery(messageId));

  // While a 503 is retried after Retry-After the query stays pending: one spinner for both.
  if (html.isPending) {
    return (
      <p role="status" className="flex items-center gap-2 py-4 text-ink-muted">
        <span className="size-4 animate-spin rounded-full border-2 border-line border-t-primary" />
        {t.contentLoading}
      </p>
    );
  }
  if (html.isError) {
    return (
      <div role="alert" className="flex items-center gap-3 py-4">
        <span>{t.contentError}</span>
        <button
          type="button"
          className="font-medium text-primary"
          onClick={() => void html.refetch()}
        >
          {t.retry}
        </button>
      </div>
    );
  }
  return <SandboxedHtml html={html.data} title={`${t.messageBody}: ${subject}`} sender={sender} />;
}
