export interface AuthUser {
  id: string;
  email: string;
  name: string;
  createdAt: number;
}

export interface AppEnv {
  DB: D1Database;
  BUCKET: R2Bucket;
  SESSION_SECRET: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
}

export interface AppVariables {
  user: AuthUser;
}

export interface AppContext {
  Bindings: AppEnv;
  Variables: AppVariables;
}
