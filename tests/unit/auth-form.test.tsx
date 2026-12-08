import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthForm } from "@/components/auth/AuthForm";

const pushMock = vi.fn();
const refreshMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: pushMock,
    refresh: refreshMock,
  }),
}));

describe("AuthForm", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    pushMock.mockReset();
    refreshMock.mockReset();
  });

  it("renders login form with email/password, Google OAuth, contextual auth prompt, and signup link", () => {
    render(
      <AuthForm
        mode="login"
        nextPath="/cookbook"
        authPrompt="Sign in to access Cookbook."
      />,
    );

    expect(screen.getByText("Sign in to access Cookbook.")).toBeInTheDocument();
    expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^sign in$/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /continue with google/i }),
    ).toBeInTheDocument();

    const signupLink = screen.getByRole("link", { name: /create an account/i });
    expect(signupLink).toHaveAttribute("href", "/signup?next=%2Fcookbook");
  });

  it("displays inline error on invalid credentials without navigating", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: "invalid_credentials",
            message: "Invalid email or password.",
          },
        }),
        { status: 401, headers: { "content-type": "application/json" } },
      ),
    );

    render(<AuthForm mode="login" nextPath="/" />);

    await user.type(screen.getByLabelText(/email/i), "ada@example.com");
    await user.type(screen.getByLabelText(/password/i), "wrong-pass");
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Invalid email or password.",
    );
    expect(pushMock).not.toHaveBeenCalled();
  });

  it("submits signup with display name and username and navigates softly via Next router without full reload", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          session: {
            user: {
              id: "user-1",
              email: "ada@example.com",
              displayName: "Chef Ada",
              username: "chef_ada",
              avatarUrl: null,
              dietaryPreferences: [],
            },
          },
          requiresEmailConfirmation: false,
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      ),
    );

    render(<AuthForm mode="signup" nextPath="/cookbook" />);

    const loginLink = screen.getByRole("link", { name: /sign in/i });
    expect(loginLink).toHaveAttribute("href", "/login?next=%2Fcookbook");

    await user.type(screen.getByLabelText(/display name/i), "Chef Ada");
    await user.type(screen.getByLabelText(/username/i), "chef_ada");
    await user.type(screen.getByLabelText(/email/i), "ada@example.com");
    await user.type(screen.getByLabelText(/password/i), "password-123");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/auth/signup",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            displayName: "Chef Ada",
            username: "chef_ada",
            email: "ada@example.com",
            password: "password-123",
          }),
        }),
      );
      expect(pushMock).toHaveBeenCalledWith("/cookbook");
      expect(refreshMock).toHaveBeenCalled();
    });
  });

  it("surfaces inline error when Google OAuth is unavailable", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: "oauth_unavailable",
            message: "Google sign-in is not configured in this local environment.",
          },
        }),
        { status: 503, headers: { "content-type": "application/json" } },
      ),
    );

    render(<AuthForm mode="login" nextPath="/" />);

    await user.click(
      screen.getByRole("button", { name: /continue with google/i }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /google sign-in is not configured/i,
    );
  });

  it("includes mobile keyboard hints on email/username inputs and full-width submit buttons", () => {
    render(<AuthForm mode="signup" nextPath="/" />);

    const emailInput = screen.getByLabelText(/email/i);
    expect(emailInput).toHaveAttribute("inputmode", "email");
    expect(emailInput).toHaveAttribute("autocapitalize", "none");
    expect(emailInput).toHaveAttribute("spellcheck", "false");

    const usernameInput = screen.getByLabelText(/username/i);
    expect(usernameInput).toHaveAttribute("autocapitalize", "none");
    expect(usernameInput).toHaveAttribute("spellcheck", "false");

    const submitBtn = screen.getByRole("button", { name: /create account/i });
    expect(submitBtn.className).toContain("w-full");
  });
});
