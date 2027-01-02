import Image from "next/image";

/** Logo itHUS: xanh ngọc trên nền sáng, xanh dương trên nền navy. */
export function Logo({
  width,
  height,
  className = "",
}: {
  width: number;
  height: number;
  className?: string;
}) {
  return (
    <>
      <Image
        src="/itHUS_LOGO.webp"
        alt="itHUS"
        width={width}
        height={height}
        loading="eager"
        className={`dark:hidden ${className}`}
      />
      <Image
        src="/itHUS_LOGO_NAVY.webp"
        alt="itHUS"
        width={width}
        height={height}
        loading="eager"
        className={`hidden dark:block ${className}`}
      />
    </>
  );
}
