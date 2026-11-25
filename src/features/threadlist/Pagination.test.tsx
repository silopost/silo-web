import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { createMockMail } from "../../test/mockMail";
import { renderApp } from "../../test/renderApp";

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

/** An Inbox of `count` conversations (Temat 1 newest), served 50 per page like the server. */
function setup(url = "/u/0/inbox", count = 120) {
  const mail = createMockMail();
  const base = mail.state.threads[2]!;
  mail.state.threads = Array.from({ length: count }, (_, i) => ({
    ...base,
    id: `t_${i + 1}`,
    subject: `Temat ${i + 1}`,
    labelIds: ["INBOX"],
  }));
  mail.state.pageSize = 50;
  server.use(...mail.handlers);
  const user = userEvent.setup();
  const app = renderApp(url);
  return { mail, user, ...app };
}

const row = (n: number) => screen.findByRole("row", { name: new RegExp(`Temat ${n},`) });
const rowIds = () => screen.getAllByRole("row").map((r) => r.getAttribute("data-thread-id"));
const ids = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => `t_${from + i}`);
const toolbar = () => screen.getByRole("toolbar", { name: "Thread list" });
const newer = () => within(toolbar()).getByRole("button", { name: "Newer" });
const older = () => within(toolbar()).getByRole("button", { name: "Older" });
const range = async (text: string) =>
  within(await screen.findByRole("toolbar", { name: "Thread list" })).findByText(text);

it("shows one page of 50 with its range; Newer is disabled on the first page", async () => {
  const { mail } = setup();
  await row(50);
  expect(await range("1–50 of 120")).toBeInTheDocument();
  expect(rowIds()).toEqual(ids(1, 50));
  expect(screen.getByRole("grid")).toHaveAttribute("aria-rowcount", "120");
  expect(newer()).toBeDisabled();
  expect(older()).toBeEnabled();
  // Only the first page is loaded: no infinite scroll.
  expect(mail.state.calls.threadPages).toEqual([null]);
});

it("Older and Newer move by a page, keep it in the URL and reuse the loaded pages", async () => {
  const { mail, user, router } = setup();
  await row(1);

  await user.click(older());
  expect(await range("51–100 of 120")).toBeInTheDocument();
  expect(rowIds()).toEqual(ids(51, 100));
  expect(router.state.location.search).toEqual({ page: 2 });
  expect(screen.getAllByRole("row")[0]).toHaveAttribute("aria-rowindex", "51");

  await user.click(older());
  expect(await range("101–120 of 120")).toBeInTheDocument();
  expect(rowIds()).toEqual(ids(101, 120));
  expect(older()).toBeDisabled();
  expect(newer()).toBeEnabled();
  expect(mail.state.calls.threadPages).toEqual([null, "50", "100"]);

  await user.click(newer());
  expect(await range("51–100 of 120")).toBeInTheDocument();
  await user.click(newer());
  expect(await range("1–50 of 120")).toBeInTheDocument();
  expect(router.state.location.search).toEqual({});
  // Back pages come from the cache (the keyset cursor only goes forward).
  expect(mail.state.calls.threadPages).toEqual([null, "50", "100"]);
});

it("another page clears the selection, and Select all takes the page's rows only", async () => {
  const { mail, user } = setup();
  await row(1);
  await user.click(screen.getByRole("checkbox", { name: "Select" }));
  expect(screen.getAllByRole("row").every((r) => r.getAttribute("aria-selected") === "true")).toBe(
    true,
  );

  await user.click(older());
  await range("51–100 of 120");
  expect(screen.getAllByRole("row").some((r) => r.getAttribute("aria-selected") === "true")).toBe(
    false,
  );
  // The cursor is on the first row of the new page.
  expect(await row(51)).toHaveAttribute("tabindex", "0");

  await user.click(screen.getByRole("checkbox", { name: "Select" }));
  await user.click(within(toolbar()).getByRole("button", { name: "Mark as unread" }));
  await waitFor(() => expect(mail.state.calls.modify).toHaveLength(1));
  expect(mail.state.calls.modify[0]!.ids).toEqual(ids(51, 100));
});

it("j stops at the last row of the page", async () => {
  const { user } = setup();
  const last = await row(50);
  last.focus();
  await user.keyboard("j");
  expect(document.activeElement).toBe(last);
  expect(screen.queryByRole("row", { name: /Temat 51,/ })).toBeNull();
});

it("opening a thread on page 2 and going back returns to page 2", async () => {
  const { user, router } = setup();
  await row(1);
  await user.click(older());
  await user.click(await row(60));

  await waitFor(() => expect(router.state.location.pathname).toBe("/u/0/inbox/t_60"));
  expect(router.state.location.search).toEqual({ page: 2 });
  await user.click(await screen.findByRole("button", { name: "Back to list" }));

  await waitFor(() => expect(router.state.location.pathname).toBe("/u/0/inbox"));
  expect(await range("51–100 of 120")).toBeInTheDocument();
  expect(rowIds()).toEqual(ids(51, 100));
});

it("another label starts on its first page", async () => {
  const { user, router } = setup();
  await row(1);
  await user.click(older());
  await range("51–100 of 120");

  await user.click(screen.getByRole("link", { name: /Starred/ }));
  await waitFor(() => expect(router.state.location.pathname).toBe("/u/0/starred"));
  await user.click(screen.getByRole("link", { name: /Inbox/ }));
  await waitFor(() => expect(router.state.location.pathname).toBe("/u/0/inbox"));
  expect(router.state.location.search).toEqual({});
  expect(await range("1–50 of 120")).toBeInTheDocument();
});

it("a page opened from the URL loads the pages before it; past the end goes to the last page", async () => {
  const { mail, router } = setup("/u/0/inbox?page=9");
  expect(await range("101–120 of 120")).toBeInTheDocument();
  expect(mail.state.calls.threadPages).toEqual([null, "50", "100"]);
  await waitFor(() => expect(router.state.location.search).toEqual({ page: 3 }));
});

it("a row that leaves the page is replaced by the first row of the next page", async () => {
  const { user } = setup();
  // The next page is loaded (the fake server pages by offset, not by keyset like the real one).
  await row(1);
  await user.click(older());
  await range("51–100 of 120");
  await user.click(newer());
  await user.click(within(await row(2)).getByRole("button", { name: "Archive" }));

  expect(await row(51)).toBeInTheDocument();
  expect(rowIds()).toEqual(["t_1", ...ids(3, 51)]);
  expect(await range("1–50 of 119")).toBeInTheDocument();
});
