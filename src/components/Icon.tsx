import React from "react";
import { icons, type LucideProps } from "lucide-react";
import { cn } from "@/lib/style";
import { MouseLeft, MouseRight } from "@/components/icons/mouseIcons";

const CUSTOM_ICONS = { MouseLeft, MouseRight } as const;

type IconName = keyof typeof icons | keyof typeof CUSTOM_ICONS;

type IconProps = LucideProps & {
  icon: IconName;
  className?: string;
};

export default function Icon({
  className,
  icon,
  ...props
}: IconProps): React.ReactNode {
  const CustomIcon = CUSTOM_ICONS[icon as keyof typeof CUSTOM_ICONS];
  if (CustomIcon) {
    return <CustomIcon className={cn("size-5 text-current", className)} {...props} />;
  }
  const LucideIcon = icons[icon as keyof typeof icons];
  return <LucideIcon className={cn("size-5 text-current", className)} {...props} />;
}
