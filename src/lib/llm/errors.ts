export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

export class SchemaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SchemaError";
  }
}

export class ProviderError extends Error {
  status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "ProviderError";
    this.status = status;
  }
}

export function isRetriableError(error: unknown): boolean {
  if (error instanceof SchemaError || error instanceof ConfigError) return false;
  if (error instanceof ProviderError) {
    if (error.status === 429) return true;
    if (error.status !== undefined && error.status >= 500) return true;
    return false;
  }
  if (error instanceof Error) {
    if (error.name === "AbortError" || error.name === "TimeoutError" || error.name === "APIConnectionTimeoutError") {
      return true;
    }
    if (error instanceof TypeError) return true;
  }
  return false;
}
