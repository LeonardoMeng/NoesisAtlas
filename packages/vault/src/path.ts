import { InvalidVaultPathError } from "@noesis/core";

export function toPathSegments(input: string): string[] {
  if (input === "" || input === ".") {
    return [];
  }
  if (
    input.includes("\0") ||
    input.includes("\\") ||
    input.startsWith("/") ||
    /^[A-Za-z]:/.test(input)
  ) {
    throw new InvalidVaultPathError(input);
  }

  const segments = input.split("/");
  if (segments.some((segment) => segment === "" || segment === "." || segment === "..")) {
    throw new InvalidVaultPathError(input);
  }
  return segments;
}

export function normalizeVaultPath(input: string): string {
  return toPathSegments(input).join("/");
}
