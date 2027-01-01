import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import Header from "./Header";
import "../App.css";

const Login = () => {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState("login");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;
    fetch("/api/me")
      .then(async (response) => {
        if (response.ok && !cancelled) navigate("/chat", { replace: true });
        else if (!response.ok && response.status !== 401) {
          throw new Error("Unable to verify your session.");
        }
      })
      .catch((requestError) => {
        if (!cancelled) {
          console.error("Failed to check the current session:", requestError);
          setError("Could not connect to Chatify. Please try again.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError("");

    try {
      const response = await fetch(`/api/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error || "Unable to authenticate.");
        return;
      }
      navigate("/chat", { replace: true });
    } catch (requestError) {
      console.error("Authentication request failed:", requestError);
      setError("Could not connect to Chatify. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="login-page">
      <Header />
      <section className="form-container" aria-label="Sign in">
        <form onSubmit={handleSubmit} className="login-form">
          <label htmlFor="username">Username</label>
          <input
            id="username"
            type="text"
            placeholder="3–24 letters, numbers, or underscores"
            autoComplete="username"
            minLength={3}
            maxLength={24}
            pattern="[A-Za-z0-9_]{3,24}"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
          />
          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            autoComplete={mode === "register" ? "new-password" : "current-password"}
            minLength={12}
            maxLength={128}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          {error && <p className="form-error" role="alert">{error}</p>}
          <button type="submit" disabled={submitting}>
            {submitting
              ? "Please wait..."
              : mode === "register"
                ? "Create account"
                : "Log in"}
          </button>
          <button
            type="button"
            className="mode-toggle"
            onClick={() => {
              setMode(mode === "login" ? "register" : "login");
              setError("");
            }}
          >
            {mode === "login"
              ? "Create a new account"
              : "Already have an account? Log in"}
          </button>
        </form>
      </section>
    </main>
  );
};

export default Login;
