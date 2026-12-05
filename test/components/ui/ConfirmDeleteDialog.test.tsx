import { describe, expect, test, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ConfirmDeleteDialog from "@/components/ui/modal/ConfirmDeleteDialog";
import DeleteViewDialog from "@/components/board/view-tabs/DeleteViewDialog";

const renderDialog = (props: Partial<React.ComponentProps<typeof ConfirmDeleteDialog>> = {}) => {
  const handlers = { onConfirm: vi.fn(), onClose: vi.fn() };
  render(<ConfirmDeleteDialog is_open title="Delete board?" confirm_label="Delete board" {...handlers} {...props} />);
  return handlers;
};

describe("ConfirmDeleteDialog", () => {
  test("renders nothing while closed", () => {
    render(<ConfirmDeleteDialog is_open={false} title="Delete board?" onConfirm={vi.fn()} onClose={vi.fn()} />);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  test("confirms and then closes", async () => {
    const handlers = renderDialog();
    await userEvent.click(screen.getByRole("button", { name: "Delete board" }));
    expect(handlers.onConfirm).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(handlers.onClose).toHaveBeenCalledTimes(1));
  });

  test("keeps the dialog open and shows the error when the confirm throws", async () => {
    const handlers = renderDialog({ onConfirm: vi.fn().mockRejectedValue({ message: "Delete that view first." }) });
    await userEvent.click(screen.getByRole("button", { name: "Delete board" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Delete that view first.");
    expect(handlers.onClose).not.toHaveBeenCalled();
  });

  test("shows the permanent note instead of the recovery note", () => {
    renderDialog({ is_permanent: true, recovery_note: "Restore from Trash." });
    expect(screen.getByText("This can't be undone.")).toBeInTheDocument();
    expect(screen.queryByText("Restore from Trash.")).toBeNull();
  });

  test("keeps the confirm button disabled until the typed text matches", async () => {
    const handlers = renderDialog({ confirm_text: "Marketing" });
    const confirm_button = screen.getByRole("button", { name: "Delete board" });
    const input = screen.getByLabelText(/to confirm/);

    expect(input).toHaveFocus();
    expect(confirm_button).toBeDisabled();

    await userEvent.type(input, "Market");
    expect(confirm_button).toBeDisabled();

    await userEvent.type(input, "ing{Enter}");
    expect(handlers.onConfirm).toHaveBeenCalledTimes(1);
  });

  test("Escape closes the dialog", async () => {
    const handlers = renderDialog();
    await userEvent.keyboard("{Escape}");
    expect(handlers.onClose).toHaveBeenCalledTimes(1);
  });
});

describe("DeleteViewDialog", () => {
  test("a filter view says its items stay in the source tab", () => {
    render(
      <DeleteViewDialog
        tab={{ id: 7, label: "My timeline", view_type: "gantt", source_label: "Main table" }}
        onConfirm={vi.fn()}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByText("My timeline")).toBeInTheDocument();
    expect(screen.getByText(/Items stay in/)).toHaveTextContent("Items stay in Main table.");
    expect(screen.queryByText(/deleted with it/)).toBeNull();
  });

  test("a view with its own data warns that its items go with it", async () => {
    const onConfirm = vi.fn();
    render(<DeleteViewDialog tab={{ id: 9, label: "Sprint board", view_type: "kanban" }} onConfirm={onConfirm} onClose={vi.fn()} />);
    expect(screen.getByText("Its groups, columns and items are deleted with it.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Delete view" }));
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ id: 9 }));
  });
});
