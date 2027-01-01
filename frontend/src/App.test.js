import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { BrowserRouter } from "react-router";
import App from "./App";
import Login from "./components/Login";

afterEach(() => {
  jest.restoreAllMocks();
  window.history.replaceState({}, "", "/");
});

test("logs in without trusting a username in the URL", async () => {
  jest
    .spyOn(global, "fetch")
    .mockResolvedValueOnce({ ok: false, status: 401 })
    .mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ username: "alice" }),
    });
  render(
    <BrowserRouter>
      <Login />
    </BrowserRouter>
  );

  fireEvent.change(screen.getByLabelText(/username/i), {
    target: { value: "Alice" },
  });
  fireEvent.change(screen.getByLabelText(/password/i), {
    target: { value: "correct-horse-1" },
  });
  fireEvent.click(screen.getByRole("button", { name: /log in/i }));

  await waitFor(() => expect(window.location.pathname).toBe("/chat"));
  expect(global.fetch).toHaveBeenCalledWith(
    "/api/login",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ username: "Alice", password: "correct-horse-1" }),
    }),
  );
  expect(localStorage.getItem("username")).toBeNull();
});

test("redirects username URLs instead of accepting them as identity", async () => {
  jest.spyOn(global, "fetch").mockResolvedValue({ ok: false, status: 401 });
  window.history.replaceState({}, "", "/chat/someone-else");

  render(
    <BrowserRouter>
      <App />
    </BrowserRouter>,
  );

  expect(await screen.findByRole("region", { name: "Sign in" })).toBeInTheDocument();
  expect(screen.queryByLabelText("Message")).not.toBeInTheDocument();
});
