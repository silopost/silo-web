import type { ListFilter } from "../../api/keys";
import type { ThreadAction } from "../../api/mutations/threads";

/** What the list and thread views need from their route. */
export type ListContext = {
  accountId: string;
  filter: ListFilter;
  /** Heading of the view. */
  title: string;
  /** Page of the list shown (1-based, PAGE_SIZE conversations); kept in the URL as ?page=. */
  page: number;
  /** Shows another page of the list (closes an open thread); replace keeps the history entry. */
  setPage: (page: number, opts?: { replace?: boolean }) => void;
  openThread: (id: string) => void;
  backToList: () => void;
};

/** Search params of a list view and its thread: ?page=<n>, left out for the first page. */
export type PageSearch = { page?: number };

export function validatePageSearch(search: Record<string, unknown>): PageSearch {
  const page = Number(search.page);
  return Number.isInteger(page) && page > 1 ? { page } : {};
}

export const pageSearch = (page: number): PageSearch => (page > 1 ? { page } : {});

/** Folder actions offered in a view (Gmail: Trash and Spam offer restore and delete forever). */
export function actionsForLabels(labelIds: string[]): ThreadAction[] {
  if (labelIds.includes("TRASH")) return ["untrash", "deleteForever"];
  if (labelIds.includes("SPAM")) return ["notSpam", "deleteForever"];
  if (labelIds.includes("INBOX")) return ["archive", "trash", "spam"];
  return ["inbox", "trash", "spam"];
}

export function actionsForView(filter: ListFilter): ThreadAction[] {
  if (filter.q !== undefined || filter.labelId === undefined) return ["archive", "trash", "spam"];
  if (filter.labelId === "ARCHIVE") return ["inbox", "trash", "spam"];
  // Scheduled messages are not in a mailbox folder yet; their row offers "Cancel send".
  if (filter.labelId === "SCHEDULED") return [];
  if (filter.labelId === "TRASH" || filter.labelId === "SPAM") {
    return actionsForLabels([filter.labelId]);
  }
  return ["archive", "trash", "spam"];
}

/** Views whose rows can be snoozed (Gmail: not Trash, Spam, Drafts or Scheduled). */
export function canSnoozeView(filter: ListFilter): boolean {
  return !["TRASH", "SPAM", "DRAFT", "SCHEDULED"].includes(filter.labelId ?? "");
}
