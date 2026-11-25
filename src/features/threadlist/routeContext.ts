import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useMemo } from "react";
import type { ListFilter } from "../../api/keys";
import { pageInList } from "../../api/mutations/cache";
import { openDraftOfThread } from "../compose/actions";
import { pageSearch, type ListContext } from "./listContext";

/** List context of a label view: /u/<n>/<label>[/<threadId>][?page=]. */
export function useLabelListContext(
  account: string,
  label: string,
  accountId: string,
  filter: ListFilter,
  title: string,
  page: number,
): ListContext {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const labelId = filter.labelId;
  return useMemo(() => {
    // An open thread keeps the list on the page that shows it (Gmail: #inbox/p2/<id>).
    const pageOf = (threadId: string) => pageInList(qc, accountId, { labelId }, threadId) ?? page;
    const showThread = (threadId: string) =>
      void navigate({
        to: "/u/$account/$label/$threadId",
        params: { account, label, threadId },
        search: pageSearch(pageOf(threadId)),
      });
    return {
      accountId,
      filter: { labelId },
      title,
      page,
      setPage: (p, opts) =>
        void navigate({
          to: "/u/$account/$label",
          params: { account, label },
          search: pageSearch(p),
          replace: opts?.replace,
        }),
      // In Drafts a row opens its draft in a compose window (Gmail); a thread without one opens.
      openThread:
        labelId === "DRAFT"
          ? (threadId: string) =>
              void openDraftOfThread(qc, threadId).then((opened) => opened || showThread(threadId))
          : showThread,
      backToList: () =>
        void navigate({
          to: "/u/$account/$label",
          params: { account, label },
          search: pageSearch(page),
        }),
    };
  }, [navigate, qc, account, label, accountId, labelId, title, page]);
}

/** List context of a search: /u/<n>/search[/<threadId>]?q=[&page=]. */
export function useSearchListContext(
  account: string,
  accountId: string,
  q: string,
  title: string,
  page: number,
): ListContext {
  const navigate = useNavigate();
  const qc = useQueryClient();
  return useMemo(
    () => ({
      accountId,
      filter: { q },
      title,
      page,
      setPage: (p: number, opts?: { replace?: boolean }) =>
        void navigate({
          to: "/u/$account/search",
          params: { account },
          search: { q, ...pageSearch(p) },
          replace: opts?.replace,
        }),
      openThread: (threadId: string) =>
        void navigate({
          to: "/u/$account/search/$threadId",
          params: { account, threadId },
          search: { q, ...pageSearch(pageInList(qc, accountId, { q }, threadId) ?? page) },
        }),
      backToList: () =>
        void navigate({
          to: "/u/$account/search",
          params: { account },
          search: { q, ...pageSearch(page) },
        }),
    }),
    [navigate, qc, account, accountId, q, title, page],
  );
}
