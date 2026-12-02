import { useEffect, useRef, useState, type PointerEvent } from "react";
import { PROJECT_TURNTABLE } from "@/constants/projectThumbnail";
import { projectClient } from "@/domain/project/projectClient";
import { cn } from "@/lib/style";
import preview from "@/assets/images/project-preview.svg";

type ProjectThumbnailProps = {
  /** 미니맵(배치도) 썸네일. 기본으로 보인다 */
  src?: string | null;
  /** 호버할 때 턴테이블을 읽어 올 프로젝트. hasTurntable 이 false 면 호버 효과가 없다 */
  projectPath?: string;
  hasTurntable?: boolean;
  /** 저장할 때마다 바뀌는 값(updatedAt). 이 값이 바뀌면 턴테이블을 다시 읽는다 */
  version?: string;
  alt: string;
  className?: string;
};

/** 읽어 온 턴테이블 스프라이트. 같은 프로젝트·저장 시각이면 다시 읽지 않는다 */
const spriteCache = new Map<string, Promise<string | null>>();

function loadSprite(path: string, version: string) {
  const key = `${path}|${version}`;
  let promise = spriteCache.get(key);
  if (!promise) {
    const client = projectClient();
    promise = client ? client.readTurntable(path).catch(() => null) : Promise.resolve(null);
    spriteCache.set(key, promise);
  }
  return promise;
}

const { frames } = PROJECT_TURNTABLE;

/**
 * 기본은 미니맵(thumbnail.webp). 카드 위에 마우스를 올리면 저장할 때 장면 둘레를 45°씩 돌며 찍은
 * 8장(turntable.webp)이 마우스 가로 위치에 따라 바뀐다. 이미지가 없는 프로젝트는 미니맵만 보인다.
 */
export default function ProjectThumbnail({
  src,
  projectPath,
  hasTurntable,
  version = "",
  alt,
  className,
}: ProjectThumbnailProps) {
  const [sprite, setSprite] = useState<{ key: string; url: string } | null>(null);
  const [frame, setFrame] = useState(0);
  const [hovering, setHovering] = useState(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const enabled = Boolean(hasTurntable && projectPath);
  const key = `${projectPath ?? ""}|${version}`;
  // 프로젝트를 다시 저장해 version 이 바뀌면 이전 스프라이트는 쓰지 않는다
  const url = sprite && sprite.key === key ? sprite.url : null;

  const handleEnter = () => {
    if (!enabled || !projectPath) return;
    setHovering(true);
    if (url) return;
    void loadSprite(projectPath, version).then((value) => {
      if (alive.current && value) setSprite({ key, url: value });
    });
  };

  const handleMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!enabled) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0;
    setFrame(Math.min(frames - 1, Math.max(0, Math.floor(ratio * frames))));
  };

  const showSprite = enabled && hovering && Boolean(url);

  return (
    <div
      className="relative h-full w-full"
      onPointerEnter={handleEnter}
      onPointerMove={handleMove}
      onPointerLeave={() => setHovering(false)}
    >
      <img src={src || preview} alt={alt} className={cn("h-full w-full object-cover", className)} draggable={false} />
      {url && (
        <div
          aria-hidden="true"
          className={cn(
            "absolute inset-0 bg-no-repeat transition-opacity duration-200",
            showSprite ? "opacity-100" : "opacity-0",
          )}
          style={{
            backgroundImage: `url(${url})`,
            backgroundSize: `${frames * 100}% 100%`,
            backgroundPosition: `${(frame / (frames - 1)) * 100}% 0`,
          }}
        />
      )}
    </div>
  );
}
