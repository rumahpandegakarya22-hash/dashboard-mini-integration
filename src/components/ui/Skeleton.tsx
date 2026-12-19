/**
 * Skeleton shimmer bersama — dipakai lintas Dashboard/Ops/Inventory.
 * Warna diambil dari token per-app (`.skeleton` di masing-masing theme-*.css),
 * mekanisme animasi (keyframe shimmer) satu-satunya, hidup di globals.css.
 */
export function Skeleton({
  height = 16,
  width = '100%',
  className = '',
  style
}: {
  height?: number | string;
  width?: number | string;
  className?: string;
  style?: React.CSSProperties;
}) {
  return <div className={`skeleton ${className}`.trim()} style={{ height, width, ...style }} />;
}

export default Skeleton;
