// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ProgressBar } from "./ProgressBar";

afterEach(cleanup);

describe("ProgressBar", () => {
  it("is described by its points, not a percentage, and never fills the whole width", () => {
    render(<ProgressBar fill={1} hue={130} label="1000000 accumulated study points" />);
    const bar = screen.getByRole("img", { name: "1000000 accumulated study points" });
    expect((bar.firstElementChild as HTMLElement).style.width).toBe("99.0%");
  });
  it("is empty with no activity", () => {
    render(<ProgressBar fill={0} hue={0} label="0 points" />);
    expect((screen.getByRole("img").firstElementChild as HTMLElement).style.width).toBe("0.0%");
  });
});
