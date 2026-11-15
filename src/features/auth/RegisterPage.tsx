import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { useAuthConfig, useMe, useRegister } from "@/lib/queries";
import { AuthShell } from "./AuthShell";
import { Field } from "./Field";
import { TurnstileWidget } from "./TurnstileWidget";

export default function RegisterPage() {
  const { data: me } = useMe();
  const {
    data: config,
    isSuccess: configReady,
    isError: configError,
    isFetching: configFetching,
    refetch: refetchConfig,
  } = useAuthConfig();
  const register = useRegister();
  const navigate = useNavigate();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);

  if (me) return <Navigate to="/" replace />;

  const siteKey = config?.turnstileSiteKey ?? null;
  const captchaRequired = siteKey !== null;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    if (!configReady) return;

    if (captchaRequired && !captchaToken) {
      setError("Please complete the verification challenge.");
      return;
    }

    register.mutate(
      {
        name,
        email,
        password,
        ...(captchaToken ? { turnstileToken: captchaToken } : {}),
      },
      {
        onSuccess: () => navigate("/", { replace: true }),
        onError: (mutationError) => {
          setError(
            mutationError instanceof ApiError
              ? mutationError.message
              : "Unable to create your account. Try again.",
          );
          setCaptchaToken(null);
          setCaptchaKey((key) => key + 1);
        },
      },
    );
  };

  return (
    <AuthShell
      title="Create your workspace"
      subtitle="Your first mind map is ready the moment you sign up."
      footer={
        <p className="text-center text-[12px] text-dash-muted">
          Already have an account?{" "}
          <Link
            to="/login"
            className="font-medium text-brand-soft hover:text-dash-text"
          >
            Sign in
          </Link>
        </p>
      }
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Field
          label="Name"
          type="text"
          name="name"
          autoComplete="name"
          placeholder="Your name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
          maxLength={80}
          autoFocus
        />
        <Field
          label="Email"
          type="email"
          name="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
        <Field
          label="Password"
          type="password"
          name="password"
          autoComplete="new-password"
          placeholder="At least 8 characters"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
          minLength={8}
          maxLength={128}
        />

        {configError ? (
          <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-300">
            <p>Unable to load registration settings. Please try again.</p>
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
            register.isPending ||
            !configReady ||
            (captchaRequired && !captchaToken)
          }
        >
          {register.isPending ? "Creating…" : "Create account"}
        </Button>
      </form>
    </AuthShell>
  );
}
