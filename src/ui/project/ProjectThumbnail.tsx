import { cn } from "@/lib/style";
import preview from "@/assets/images/project-preview.svg";

type ProjectThumbnailProps = {
  src?: string | null;
  alt: string;
  className?: string;
};

/** 프로젝트 폴더의 thumbnail.png, 없으면 기본 미리보기. */
export default function ProjectThumbnail({ src, alt, className }: ProjectThumbnailProps) {
  return (
    <img
      src={src || preview}
      alt={alt}
      className={cn("h-full w-full object-cover", className)}
      draggable={false}
    />
  );
}
