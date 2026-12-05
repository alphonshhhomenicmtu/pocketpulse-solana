interface SparklineProps {
  points: number[];
  width?: number;
  height?: number;
  positive?: boolean;
  label?: string;
}

export function Sparkline({
  points,
  width = 104,
  height = 32,
  positive = true,
  label = '7-day price trend',
}: SparklineProps) {
  if (!points || points.length < 2) {
    return (
      <svg width={width} height={height} role="img" aria-label={label}>
        <line
          x1={2}
          y1={height / 2}
          x2={width - 2}
          y2={height / 2}
          stroke="#cbd5e1"
          strokeWidth={1.75}
          strokeDasharray="3 3"
        />
      </svg>
    );
  }

  // Downsample long 168-hour arrays to ~36 smooth points for crisp lightweight rendering.
  const stride = Math.max(1, Math.floor(points.length / 36));
  const sampled: number[] = [];
  for (let i = 0; i < points.length; i += stride) {
    sampled.push(points[i]);
  }
  if (sampled[sampled.length - 1] !== points[points.length - 1]) {
    sampled.push(points[points.length - 1]);
  }

  const min = Math.min(...sampled);
  const max = Math.max(...sampled);
  const span = max - min || max * 0.01 || 1;
  const padX = 2;
  const padY = 4;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const coords = sampled.map((val, idx) => {
    const x = padX + (idx / (sampled.length - 1)) * innerW;
    const y = padY + innerH - ((val - min) / span) * innerH;
    return [x, y] as const;
  });

  const linePath = coords
    .map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
    .join(' ');

  const areaPath = `${linePath} L${coords[coords.length - 1][0].toFixed(1)},${(height - padY).toFixed(
    1,
  )} L${coords[0][0].toFixed(1)},${(height - padY).toFixed(1)} Z`;

  const stroke = positive ? '#059669' : '#dc2626';
  const fill = positive ? 'rgba(5, 150, 105, 0.12)' : 'rgba(220, 38, 38, 0.10)';

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      <path d={areaPath} fill={fill} />
      <path d={linePath} fill="none" stroke={stroke} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
