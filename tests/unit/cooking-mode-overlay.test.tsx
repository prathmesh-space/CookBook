import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CookingModeOverlay } from "@/components/recipes/CookingModeOverlay";
import type { RecipeInstruction } from "@/lib/domain/types";
import type { ScaledIngredient } from "@/lib/recipes/scaling";

const SAMPLE_INSTRUCTIONS: RecipeInstruction[] = [
  { stepNumber: 1, text: "Boil salted water." },
  { stepNumber: 2, text: "Simmer for 1 min and rest 10 sec." },
  { stepNumber: 3, text: "Serve warm." },
];

const SAMPLE_INGREDIENTS: ScaledIngredient[] = [
  {
    name: "whole milk",
    unit: "cup",
    baseAmount: 0.5,
    scaledAmount: 0.5,
    formattedAmount: "0.5",
  },
  {
    name: "brown sugar",
    unit: "tbsp",
    baseAmount: 1.5,
    scaledAmount: 1.5,
    formattedAmount: "1.5",
  },
];

function renderOverlay(
  overrides: Partial<React.ComponentProps<typeof CookingModeOverlay>> = {},
) {
  const onChangeServings = vi.fn();
  const onToggleIngredient = vi.fn();
  const onClearChecked = vi.fn();
  const onClose = vi.fn();

  const view = render(
    <CookingModeOverlay
      recipeTitle="Creamy Oats"
      instructions={SAMPLE_INSTRUCTIONS}
      scaledIngredients={SAMPLE_INGREDIENTS}
      targetServings={2}
      onChangeServings={onChangeServings}
      checkedIndices={new Set([0])}
      onToggleIngredient={onToggleIngredient}
      onClearChecked={onClearChecked}
      onClose={onClose}
      {...overrides}
    />,
  );

  return {
    ...view,
    onChangeServings,
    onToggleIngredient,
    onClearChecked,
    onClose,
  };
}

describe("CookingModeOverlay", () => {
  const originalWakeLock = Object.getOwnPropertyDescriptor(
    navigator,
    "wakeLock",
  );
  const originalAudioContext = window.AudioContext;

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.style.overflow = "";
    if (originalWakeLock) {
      Object.defineProperty(navigator, "wakeLock", originalWakeLock);
    } else {
      Reflect.deleteProperty(navigator, "wakeLock");
    }
    window.AudioContext = originalAudioContext;
  });

  it("navigates one step at a time and closes on Finish Cooking", async () => {
    const user = userEvent.setup();
    const { onClose } = renderOverlay();

    expect(
      screen.getByRole("dialog", { name: /cooking mode: creamy oats/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/step 1 of 3/i)).toBeInTheDocument();
    expect(screen.getByText("Boil salted water.")).toBeInTheDocument();

    const prevButton = screen.getByRole("button", { name: /previous/i });
    expect(prevButton).toBeDisabled();

    await user.click(screen.getByRole("button", { name: /^next$/i }));
    expect(screen.getByText(/step 2 of 3/i)).toBeInTheDocument();
    expect(
      screen.getByText("Simmer for 1 min and rest 10 sec."),
    ).toBeInTheDocument();
    expect(prevButton).toBeEnabled();

    await user.click(screen.getByRole("button", { name: /^next$/i }));
    expect(screen.getByText(/step 3 of 3/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /finish cooking/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("runs multiple concurrent step timers, handles completion without AudioContext, and supports controls", () => {
    vi.useFakeTimers();
    Reflect.deleteProperty(window, "AudioContext");

    renderOverlay();
    fireEvent.click(screen.getByRole("button", { name: /^next$/i }));

    fireEvent.click(
      screen.getByRole("button", { name: /start 1 min timer/i }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: /start 10 sec timer/i }),
    );

    const timerRegion = screen.getByRole("region", { name: /active timers/i });
    expect(within(timerRegion).getByText("01:00")).toBeInTheDocument();
    expect(within(timerRegion).getByText("00:10")).toBeInTheDocument();

    // Pause the 1 min timer, let the 10 sec timer finish
    const pauseButtons = within(timerRegion).getAllByRole("button", {
      name: /pause timer/i,
    });
    fireEvent.click(pauseButtons[0]);

    act(() => {
      vi.advanceTimersByTime(10_000);
    });

    expect(within(timerRegion).getByText("01:00")).toBeInTheDocument();
    expect(within(timerRegion).getByText(/done/i)).toBeInTheDocument();

    // Resume and add 1 minute, then reset and dismiss
    fireEvent.click(
      within(timerRegion).getByRole("button", { name: /resume timer/i }),
    );
    const plusOneButtons = within(timerRegion).getAllByRole("button", {
      name: /\+1m/i,
    });
    fireEvent.click(plusOneButtons[0]);
    expect(within(timerRegion).getByText("02:00")).toBeInTheDocument();

    const resetButtons = within(timerRegion).getAllByRole("button", {
      name: /reset timer/i,
    });
    fireEvent.click(resetButtons[1]);
    expect(within(timerRegion).getByText("00:10")).toBeInTheDocument();

    const dismissButtons = within(timerRegion).getAllByRole("button", {
      name: /dismiss timer/i,
    });
    fireEvent.click(dismissButtons[1]);
    expect(within(timerRegion).queryByText("00:10")).not.toBeInTheDocument();
  });

  it("acquires Screen Wake Lock, re-acquires on visibilitychange, and degrades when unsupported or rejected", async () => {
    const releaseMock = vi.fn().mockResolvedValue(undefined);
    let releaseHandler: (() => void) | null = null;
    const sentinel = {
      released: false,
      release: releaseMock,
      addEventListener: vi.fn((event: string, cb: () => void) => {
        if (event === "release") releaseHandler = cb;
      }),
      removeEventListener: vi.fn(),
    };
    const requestMock = vi.fn().mockResolvedValue(sentinel);
    Object.defineProperty(navigator, "wakeLock", {
      configurable: true,
      value: { request: requestMock },
    });

    const { unmount } = renderOverlay();

    expect(await screen.findByText(/screen awake/i)).toBeInTheDocument();
    expect(requestMock).toHaveBeenCalledWith("screen");

    // Simulate OS releasing wake lock when tab hides, then returning to tab
    act(() => {
      releaseHandler?.();
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value: "visible",
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });

    expect(requestMock).toHaveBeenCalledTimes(2);
    await waitFor(() =>
      expect(screen.getByText(/screen awake/i)).toBeInTheDocument(),
    );
    unmount();
    expect(releaseMock).toHaveBeenCalled();

    // Rejected wakeLock should not throw or show Screen awake badge
    Object.defineProperty(navigator, "wakeLock", {
      configurable: true,
      value: { request: vi.fn().mockRejectedValue(new Error("blocked")) },
    });
    renderOverlay();
    await waitFor(() =>
      expect(screen.queryByText(/screen awake/i)).not.toBeInTheDocument(),
    );
  });

  it("supports horizontal touch swipe navigation without advancing on vertical scroll swipes", () => {
    renderOverlay();
    const stage = screen.getByRole("main");

    // Vertical swipe should not change steps
    fireEvent.touchStart(stage, {
      changedTouches: [{ clientX: 150, clientY: 300 }],
    });
    fireEvent.touchEnd(stage, {
      changedTouches: [{ clientX: 140, clientY: 180 }],
    });
    expect(screen.getByText(/step 1 of 3/i)).toBeInTheDocument();

    // Horizontal swipe left advances to Step 2
    fireEvent.touchStart(stage, {
      changedTouches: [{ clientX: 250, clientY: 200 }],
    });
    fireEvent.touchEnd(stage, {
      changedTouches: [{ clientX: 120, clientY: 205 }],
    });
    expect(screen.getByText(/step 2 of 3/i)).toBeInTheDocument();
  });

  it("shares Ingredients drawer controls and protects input focus from arrow-key stepping and nested Escape", async () => {
    const user = userEvent.setup();
    const { onChangeServings, onToggleIngredient, onClose } = renderOverlay();

    await user.click(
      screen.getByRole("button", { name: /ingredients \(1\/2\)/i }),
    );

    const drawer = screen.getByRole("dialog", { name: /recipe ingredients/i });
    expect(within(drawer).getByText(/1\/2 cup whole milk/i)).toBeInTheDocument();
    expect(
      within(drawer).getByText(/1 1\/2 tbsp brown sugar/i),
    ).toBeInTheDocument();

    const sugarCheckbox = within(drawer).getByRole("checkbox", {
      name: /brown sugar/i,
    });
    await user.click(sugarCheckbox);
    expect(onToggleIngredient).toHaveBeenCalledWith(1);

    await user.click(
      within(drawer).getByRole("button", { name: /increase servings/i }),
    );
    expect(onChangeServings).toHaveBeenCalledWith(3);

    // ArrowRight inside servings input must not advance the cooking step
    const servingsInput = within(drawer).getByLabelText(/^servings$/i);
    servingsInput.focus();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByText(/step 1 of 3/i)).toBeInTheDocument();

    // First Escape closes Ingredients drawer; second Escape closes Cooking Mode
    fireEvent.keyDown(window, { key: "Escape" });
    expect(
      screen.queryByRole("dialog", { name: /recipe ingredients/i }),
    ).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByText(/step 2 of 3/i)).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("centers short steps via my-auto without clipping overflow and syncs active timers against wall-clock time on visibilitychange", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-03T12:00:00.000Z"));
    Reflect.deleteProperty(window, "AudioContext");

    renderOverlay();
    const stage = screen.getByRole("main");
    expect(stage).not.toHaveClass("justify-center");
    expect(stage.firstElementChild).toHaveClass("my-auto");

    fireEvent.click(screen.getByRole("button", { name: /^next$/i }));
    fireEvent.click(
      screen.getByRole("button", { name: /start 1 min timer/i }),
    );

    const timerRegion = screen.getByRole("region", { name: /active timers/i });
    expect(within(timerRegion).getByText("01:00")).toBeInTheDocument();

    // Simulate 25s passing while browser throttled intervals in a background tab
    act(() => {
      vi.setSystemTime(new Date("2026-12-03T12:00:25.000Z"));
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value: "visible",
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });

    expect(within(timerRegion).getByText("00:35")).toBeInTheDocument();
  });

  it("renders step-matched inline ingredient chips for the active step and updates when scaledIngredients change", async () => {
    const user = userEvent.setup();
    const instructions: RecipeInstruction[] = [
      { stepNumber: 1, text: "Whisk whole milk and brown sugar together." },
      { stepNumber: 2, text: "Serve warm." },
    ];

    const { rerender, onChangeServings, onToggleIngredient, onClearChecked, onClose } =
      renderOverlay({ instructions });

    const stepChips = screen.getByRole("group", { name: /step 1 ingredients/i });
    expect(within(stepChips).getByText("1/2 cup · whole milk")).toBeInTheDocument();
    expect(within(stepChips).getByText("1 1/2 tbsp · brown sugar")).toBeInTheDocument();

    const doubledIngredients: ScaledIngredient[] = SAMPLE_INGREDIENTS.map((item) => ({
      ...item,
      scaledAmount: item.scaledAmount * 2,
      formattedAmount: String(item.scaledAmount * 2),
    }));

    rerender(
      <CookingModeOverlay
        recipeTitle="Creamy Oats"
        instructions={instructions}
        scaledIngredients={doubledIngredients}
        targetServings={4}
        onChangeServings={onChangeServings}
        checkedIndices={new Set([0])}
        onToggleIngredient={onToggleIngredient}
        onClearChecked={onClearChecked}
        onClose={onClose}
      />,
    );

    expect(within(stepChips).getByText("1 cup · whole milk")).toBeInTheDocument();
    expect(within(stepChips).getByText("3 tbsp · brown sugar")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^next$/i }));
    expect(
      screen.queryByRole("group", { name: /step 2 ingredients/i }),
    ).not.toBeInTheDocument();
  });

  it("renders a quick Cooked It! trigger when onCookedIt is provided", async () => {
    const user = userEvent.setup();
    const onCookedIt = vi.fn().mockResolvedValue(true);

    renderOverlay({ onCookedIt });

    const cookedBtn = screen.getByRole("button", { name: /cooked it!/i });
    await user.click(cookedBtn);

    expect(onCookedIt).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /cooked it!/i })).toHaveTextContent(
        /logged/i,
      );
    });
  });

  it("renders Ingredients drawer with dimmed backdrop, 44px controls, Escape dismissal, and focus restoration", async () => {
    const user = userEvent.setup();
    const { onClose } = renderOverlay();

    const trigger = screen.getByRole("button", { name: /ingredients \(1\/2\)/i });
    await user.click(trigger);

    const drawer = screen.getByRole("dialog", { name: /recipe ingredients/i });
    expect(drawer).toBeInTheDocument();

    const closeBtn = within(drawer).getByRole("button", {
      name: /close ingredients/i,
    });
    expect(closeBtn).toHaveFocus();
    expect(closeBtn.className).toMatch(/min-h-11/);
    expect(
      within(drawer).getByRole("button", { name: /decrease servings/i }).className,
    ).toMatch(/h-11/);
    expect(
      within(drawer).getByRole("button", { name: /increase servings/i }).className,
    ).toMatch(/h-11/);
    expect(
      within(drawer).getByRole("button", { name: /clear checked items/i })
        .className,
    ).toMatch(/min-h-11/);

    // Clicking backdrop closes drawer and restores focus to trigger without closing Cooking Mode
    const backdrop = screen.getByTestId("ingredients-drawer-backdrop");
    await user.click(backdrop);
    expect(
      screen.queryByRole("dialog", { name: /recipe ingredients/i }),
    ).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(trigger).toHaveFocus();

    // Re-open and press Escape: closes drawer and restores focus without closing Cooking Mode
    await user.click(trigger);
    expect(
      screen.getByRole("dialog", { name: /recipe ingredients/i }),
    ).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: /recipe ingredients/i }),
    ).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(trigger).toHaveFocus();
  });

  it("renders 44px mobile touch targets on active timer strip controls", async () => {
    const user = userEvent.setup();
    renderOverlay();

    await user.click(screen.getByRole("button", { name: /^next$/i }));
    await user.click(screen.getByRole("button", { name: /start 1 min timer/i }));

    const timerRegion = screen.getByRole("region", { name: /active timers/i });
    expect(
      within(timerRegion).getByRole("button", { name: /pause timer/i }).className,
    ).toMatch(/min-h-11/);
    expect(
      within(timerRegion).getByRole("button", { name: /\+1m/i }).className,
    ).toMatch(/min-h-11/);
    expect(
      within(timerRegion).getByRole("button", { name: /reset timer/i }).className,
    ).toMatch(/min-h-11/);
    expect(
      within(timerRegion).getByRole("button", { name: /dismiss timer/i })
        .className,
    ).toMatch(/min-h-11/);
  });
});
