import type * as React from "react";
import { MinimalCard } from "@/components/ui/minimal-card";
import { cn } from "@/lib/utils";

type SettingsCardProps = React.ComponentProps<"div">;

export default function SettingsCard({
  className,
  children,
}: SettingsCardProps) {
  return (
    <MinimalCard
      className={cn("flex flex-col w-full max-w-160 p-4 gap-4", className)}
    >
      {children}
    </MinimalCard>
  );
}
