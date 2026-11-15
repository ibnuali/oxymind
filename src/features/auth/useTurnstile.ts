import { useCallback, useState } from "react";
import { useAuthConfig } from "@/lib/queries";

export function useTurnstile() {
  const {
    data: config,
    isSuccess: configReady,
    isError: configError,
    isFetching: configFetching,
    refetch: refetchConfig,
  } = useAuthConfig();
  const [token, setToken] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);

  const reset = useCallback(() => {
    setToken(null);
    setResetKey((key) => key + 1);
  }, []);

  const siteKey = config?.turnstileSiteKey ?? null;

  return {
    siteKey,
    required: siteKey !== null,
    token,
    setToken,
    resetKey,
    reset,
    configReady,
    configError,
    configFetching,
    refetchConfig,
  };
}
