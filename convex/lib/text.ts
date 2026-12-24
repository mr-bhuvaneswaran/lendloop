import { ConvexError } from "convex/values";

/** Trims the value and rejects it when it is empty or too long. */
export function cleanText(label: string, value: string, max: number): string {
  const text = value.trim();
  if (!text) throw new ConvexError(`${label} is required.`);
  if (text.length > max) {
    throw new ConvexError(`${label} can have up to ${max} characters.`);
  }
  return text;
}
