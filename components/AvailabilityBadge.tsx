import { availabilityLabels } from "@/lib/labels";
import { Badge } from "./ui";

const tones = { available: "good", booked: "wait", out: "plain" } as const;

export function AvailabilityBadge({
  value,
}: {
  value: keyof typeof availabilityLabels;
}) {
  return <Badge tone={tones[value]}>{availabilityLabels[value]}</Badge>;
}
