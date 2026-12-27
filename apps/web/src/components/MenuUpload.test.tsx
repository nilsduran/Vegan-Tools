// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as auth from "../auth";
import { MenuUpload } from "./MenuUpload";

const page = (name: string) => new File(["x"], name, { type: "image/png" });
const readFiles = vi.fn(async () => {});
const readLink = vi.fn(async () => {});

function open(user: unknown = null) {
  vi.spyOn(auth, "useAuth").mockReturnValue({ user } as ReturnType<typeof auth.useAuth>);
  function Page() {
    const [files, setFiles] = useState<File[]>([]);
    return <MenuUpload title="Add the menu" files={files} onFilesChange={setFiles} onReadFiles={readFiles} onReadLink={readLink} />;
  }
  const { container } = render(<Page />);
  const input = container.querySelector<HTMLInputElement>("input[type=file]")!;
  return { choose: (...files: File[]) => fireEvent.change(input, { target: { files } }) };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it("says, before uploading, that without an account only that person will see the menu", () => {
  const notice = "Without an account, only you will see the menu you upload.";
  open();
  expect(screen.getByText(notice)).toBeDefined();
  cleanup();
  open({ id: "ana" });
  expect(screen.queryByText(notice)).toBeNull();
});

it("reads several pages together, up to eight, and lets one be taken out", async () => {
  const { choose } = open();
  choose(page("1.png"));
  choose(...Array.from({ length: 8 }, (_, index) => page(`${index + 2}.png`)));
  expect(screen.getByRole("alert").textContent).toMatch(/8/);
  expect(screen.queryByText("9.png")).toBeNull();
  expect(screen.queryByRole("button", { name: "Add another page" })).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Remove: 1.png" }));
  expect(screen.queryByRole("alert")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Read the menu" }));
  await waitFor(() => expect(readFiles).toHaveBeenCalledTimes(1));
  expect((readFiles.mock.calls[0] as unknown as [File[]])[0].map((file) => file.name)).toEqual(["2.png", "3.png", "4.png", "5.png", "6.png", "7.png", "8.png"]);
});

it("accepts a link without its protocol", async () => {
  open();
  fireEvent.change(screen.getByLabelText("Or paste its link"), { target: { value: "bar.example/carta" } });
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  await waitFor(() => expect(readLink).toHaveBeenCalledWith("https://bar.example/carta"));
});
