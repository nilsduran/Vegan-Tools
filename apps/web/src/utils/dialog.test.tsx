// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useDialog } from "./dialog";

function Dialog({ name, onClose, autoFocus = false }: { name: string; onClose: () => void; autoFocus?: boolean }) {
  const ref = useDialog(true, onClose);
  return (
    <div ref={ref} tabIndex={-1} role="dialog" aria-label={name}>
      <button type="button" onClick={onClose}>{`Close ${name}`}</button>
      <input aria-label={`${name} field`} autoFocus={autoFocus} />
    </div>
  );
}

function Page({ autoFocus = false }: { autoFocus?: boolean }) {
  const [open, setOpen] = useState<string>();
  return (
    <>
      <button type="button" onClick={() => setOpen("first")}>Open</button>
      <button type="button">Elsewhere</button>
      {open === "first" && <Dialog key="first" name="first" autoFocus={autoFocus} onClose={() => setOpen(undefined)} />}
      {open === "second" && <Dialog key="second" name="second" onClose={() => setOpen(undefined)} />}
      <button type="button" onClick={() => setOpen("second")}>Replace</button>
    </>
  );
}

function openWith(name: string) {
  const opener = screen.getByRole("button", { name });
  opener.focus();
  fireEvent.click(opener);
  return opener;
}

describe("useDialog", () => {
  afterEach(cleanup);

  it("moves the focus in, and gives it back when Escape closes the dialog", () => {
    render(<Page />);
    const opener = openWith("Open");
    expect(document.activeElement).toBe(screen.getByRole("dialog"));

    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("leaves the focus on a field with autoFocus and still gives it back", () => {
    render(<Page autoFocus />);
    const opener = openWith("Open");
    expect(document.activeElement).toBe(screen.getByLabelText("first field"));

    fireEvent.click(screen.getByRole("button", { name: "Close first" }));
    expect(document.activeElement).toBe(opener);
  });

  it("keeps Tab inside, in both directions and also when the focus was lost", () => {
    render(<Page />);
    openWith("Open");
    const first = screen.getByRole("button", { name: "Close first" });
    const last = screen.getByLabelText("first field");

    last.focus();
    fireEvent.keyDown(last, { key: "Tab" });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(first, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);
    last.blur();
    fireEvent.keyDown(document.body, { key: "Tab" });
    expect(document.activeElement).toBe(first);
  });

  it("gives the focus back to the page when one dialog replaces another", () => {
    render(<Page />);
    const opener = openWith("Open");
    fireEvent.click(screen.getByRole("button", { name: "Replace" }));
    expect(document.activeElement).toBe(screen.getByRole("dialog", { name: "second" }));

    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(opener.isConnected).toBe(true);
    expect(document.activeElement).toBe(opener);
  });
});
