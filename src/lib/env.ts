import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().min(1).optional(),
  GROQ_API_KEY: z.string().optional(),
  GROQ_MODEL: z.string().default("openai/gpt-oss-120b"),
  GROQ_BASE_URL: z.string().url().default("https://api.groq.com/openai/v1"),
  FREEAI_API_KEY: z.string().optional(),
  FREEAI_MODEL: z.string().default("auto/coding:free"),
  FREEAI_BASE_URL: z.string().url().default("https://www.freeai.com/api/v1"),
  APP_URL: z.string().url().default("http://localhost:3000"),
  AUTH_TOKEN_SECRET: z.string().default("dev-auth-token-secret-change-in-production"),
  SESSION_SECRET: z.string().default("dev-session-secret-change-in-production"),
  EVAL_MODE: z.enum(["true", "false"]).default("false"),
  EVAL_TOKEN_SECRET: z.string().optional(),
  EVAL_API_KEY: z.string().optional(),
  DATASET_DIR: z.string().optional(),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

export type AppEnv = z.infer<typeof envSchema>;

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (cachedEnv) return cachedEnv;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error("Invalid environment configuration:", parsed.error.flatten().fieldErrors);
    throw new Error("Invalid environment configuration");
  }
  cachedEnv = parsed.data;
  return cachedEnv;
}

export function isEvalModeEnabled(): boolean {
  const env = getEnv();
  return env.EVAL_MODE === "true" || env.NODE_ENV !== "production";
}
