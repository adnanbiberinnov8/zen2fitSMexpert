import { createCanvas, registerFont } from 'canvas';
import path from 'path';

interface CountdownTimerOptions {
  endDate: Date;
  bgColor?: string;
  numberColor?: string;
  labelColor?: string;
  boxBgColor?: string;
  dayLabel?: string;
  hourLabel?: string;
  minLabel?: string;
  secLabel?: string;
  width?: number;
  showDays?: boolean;
}

export function generateCountdownImage(options: CountdownTimerOptions): Buffer {
  const {
    endDate,
    bgColor = 'transparent',
    numberColor = '#1E3A5F',
    labelColor = '#6B7280',
    boxBgColor = '#f5f5f5',
    dayLabel = 'DAYS',
    hourLabel = 'HOURS',
    minLabel = 'MIN',
    secLabel = 'SEC',
    width = 400,
    showDays = true
  } = options;

  // Calculate time remaining
  const now = new Date();
  const diff = Math.max(0, endDate.getTime() - now.getTime());
  
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  const seconds = Math.floor((diff % (1000 * 60)) / 1000);

  // Canvas dimensions
  const units = showDays ? 4 : 3;
  const boxWidth = 70;
  const boxHeight = 70;
  const spacing = 10;
  const totalWidth = units * boxWidth + (units - 1) * spacing;
  const height = 90;
  
  const canvas = createCanvas(totalWidth, height);
  const ctx = canvas.getContext('2d');

  // Background (transparent or colored)
  if (bgColor !== 'transparent') {
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, totalWidth, height);
  }

  // Draw each unit
  const unitData = showDays 
    ? [
        { value: String(days).padStart(2, '0'), label: dayLabel },
        { value: String(hours).padStart(2, '0'), label: hourLabel },
        { value: String(minutes).padStart(2, '0'), label: minLabel },
        { value: String(seconds).padStart(2, '0'), label: secLabel }
      ]
    : [
        { value: String(hours).padStart(2, '0'), label: hourLabel },
        { value: String(minutes).padStart(2, '0'), label: minLabel },
        { value: String(seconds).padStart(2, '0'), label: secLabel }
      ];

  unitData.forEach((unit, idx) => {
    const x = idx * (boxWidth + spacing);
    const y = 0;

    // Box background with rounded corners
    ctx.fillStyle = boxBgColor;
    roundRect(ctx, x, y, boxWidth, boxHeight, 8);
    ctx.fill();

    // Number
    ctx.fillStyle = numberColor;
    ctx.font = 'bold 28px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(unit.value, x + boxWidth / 2, y + boxHeight / 2 - 5);

    // Label
    ctx.fillStyle = labelColor;
    ctx.font = '10px Arial';
    ctx.fillText(unit.label, x + boxWidth / 2, y + boxHeight - 12);
  });

  return canvas.toBuffer('image/png');
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export function getCountdownImageUrl(
  baseUrl: string,
  endDate: Date,
  options: Partial<CountdownTimerOptions> = {}
): string {
  const params = new URLSearchParams();
  params.set('to', Math.floor(endDate.getTime() / 1000).toString());
  
  if (options.bgColor) params.set('bg', options.bgColor.replace('#', ''));
  if (options.numberColor) params.set('fg', options.numberColor.replace('#', ''));
  if (options.labelColor) params.set('lc', options.labelColor.replace('#', ''));
  if (options.boxBgColor) params.set('boxBg', options.boxBgColor.replace('#', ''));
  if (options.dayLabel) params.set('day', options.dayLabel);
  if (options.hourLabel) params.set('hour', options.hourLabel);
  if (options.minLabel) params.set('min', options.minLabel);
  if (options.secLabel) params.set('sec', options.secLabel);
  if (options.showDays === false) params.set('showDays', '0');

  return `${baseUrl}/api/countdown?${params.toString()}`;
}
