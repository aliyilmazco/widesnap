import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  ChevronLeftIcon,
  InfoIcon,
  MoonIcon,
  SettingsIcon,
  SunIcon,
  TimerIcon,
} from "@/popup/PopupIcons";

describe("PopupIcons", () => {
  it("keeps every icon decorative inside its labelled control", () => {
    const { container } = render(
      <>
        <SunIcon />
        <MoonIcon />
        <TimerIcon />
        <ChevronLeftIcon />
        <SettingsIcon />
        <InfoIcon />
      </>,
    );

    const icons = container.querySelectorAll("svg");
    expect(icons).toHaveLength(6);
    icons.forEach((icon) => expect(icon).toHaveAttribute("aria-hidden", "true"));
  });
});
