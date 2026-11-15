import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { useLogin, useMe } from "@/lib/queries";
import { AuthShell } from "./AuthShell";
import { Field } from "./Field";
import { TurnstileWidget } from "./TurnstileWidget";
import { useTurnstile } from "./useTurnstile";

export default function LoginPage() {
  const { data: me } = useMe();
  const {
    siteKey,
    required: captchaRequired,
    token: captchaToken,
    setToken: setCaptchaToken,
    resetKey: captchaKey,
    reset: resetCaptcha,
    configReady,
    configError,
    configFetching,
    refetchConfig,
  } = useTurnstile();
  const login = useLogin();
  const navigate = useNavigate();
  const location = useLocation();
  const from =
    (location.state as { from?: string } | null)?.from ?? "/";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (me) return <Navigate to="/" replace />;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    if (!configReady) return;

    if (captchaRequired && !captchaToken) {
      setError("Please complete the verification challenge.");
      return;
    }

    login.mutate(
      {
        email,
        password,
        ...(captchaToken ? { turnstileToken: captchaToken } : {}),
      },
      {
        onSuccess: () => navigate(from, { replace: true }),
        onError: (mutationError) => {
          setError(
            mutationError instanceof ApiError
              ? mutationError.message
              : "Unable to sign in. Try again.",
          );
          resetCaptcha();
        },
      },
    );
  };

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to open your maps and keep building."
      footer={
        <p className="text-center text-[12px] text-dash-muted">
          New to Oxymind?{" "}
          <Link
            to="/register"
            className="font-medium text-brand-soft hover:text-dash-text"
          >
            Create an account
          </Link>
        </p>
      }
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Field
          label="Email"
          type="email"
          name="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
          autoFocus
        />
        <Field
          label="Password"
          type="password"
          name="password"
          autoComplete="current-password"
          placeholder="Your password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />

        {configError ? (
          <div
            role="alert"
            className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-300"
          >
            <p>Unable to load sign-in settings. Please try again.</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-2"
              disabled={configFetching}
              onClick={() => void refetchConfig()}
            >
              {configFetching ? "Retrying…" : "Retry"}
            </Button>
          </div>
        ) : null}

        {siteKey ? (
          <TurnstileWidget
            siteKey={siteKey}
            resetKey={captchaKey}
            onToken={setCaptchaToken}
          />
        ) : null}

        {error ? (
          <p
            role="alert"
            className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-300"
          >
            {error}
          </p>
        ) : null}

        <Button
          type="submit"
          className="mt-1 w-full"
          disabled={
            login.isPending ||
            !configReady ||
            (captchaRequired && !captchaToken)
          }
        >
          {login.isPending ? "Signing in…" : "Sign in"}
        </Button>
      </form>
    </AuthShell>
  );
}
