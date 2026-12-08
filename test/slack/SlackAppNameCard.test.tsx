import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SlackAppNameCard from "@/components/administration/slack/SlackAppNameCard";
import type { SlackAppIdentityDto } from "@/types/slack";

const service_mock = vi.hoisted(() => ({
  getAppIdentity: vi.fn(),
  renameApp: vi.fn(),
}));

vi.mock("@/services/slack.service", () => ({ slackService: service_mock }));

const identity = (overrides: Partial<SlackAppIdentityDto> = {}): SlackAppIdentityDto => ({
  app_key: "environment",
  app_id: "A0ENVAPP",
  expected_name: "Blueprint",
  workspace_name: "97th Floor",
  app_name: "Blueprint",
  bot_name: "Workspace 97th",
  bot_username: "workspace_97th",
  state: "outdated",
  can_rename: true,
  error: null,
  checked_at: "2026-12-08T10:00:00Z",
  ...overrides,
});

describe("SlackAppNameCard", () => {
  beforeEach(() => {
    service_mock.getAppIdentity.mockReset();
    service_mock.renameApp.mockReset();
  });

  it("shows the old sender name next to the product name and renames with a token", async () => {
    service_mock.getAppIdentity.mockResolvedValue(identity());
    service_mock.renameApp.mockResolvedValue({
      message: "Slack now shows the app as Blueprint.",
      identity: identity({ bot_name: "Blueprint", state: "up_to_date" }),
    });

    render(<SlackAppNameCard app_key="environment" />);

    expect(await screen.findByText("Old name")).toBeInTheDocument();
    expect(screen.getAllByText("Workspace 97th").length).toBeGreaterThan(0);
    expect(screen.getByText("After rename")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Rename to Blueprint" }));
    const submit = screen.getByRole("button", { name: "Rename to Blueprint" });
    expect(submit).toBeDisabled();

    await userEvent.type(screen.getByLabelText("Configuration token"), "xoxe.xoxp-1-token");
    await userEvent.click(submit);

    expect(service_mock.renameApp).toHaveBeenCalledWith("environment", "xoxe.xoxp-1-token");
    expect(await screen.findByText("Slack now shows the app as Blueprint.")).toBeInTheDocument();
    expect(screen.getByText("Up to date")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Rename to Blueprint" })).not.toBeInTheDocument();
  });

  it("offers no rename when the names are already right", async () => {
    service_mock.getAppIdentity.mockResolvedValue(identity({ bot_name: "Blueprint", bot_username: "blueprint", state: "up_to_date" }));

    render(<SlackAppNameCard app_key="environment" />);

    expect(await screen.findByText("Up to date")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Rename/ })).not.toBeInTheDocument();
  });
});
