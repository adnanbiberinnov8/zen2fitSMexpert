const NECIG_BASE_URL = process.env.NECIG_BASE_URL || "https://necig-production.up.railway.app";

export interface CountdownConfig {
  time: string;
  width?: number;
  height?: number;
  bg?: string;
  color?: string;
  labelColor?: string;
  separatorColor?: string;
  fontSize?: number;
  font?: string;
  fontWeight?: "normal" | "bold";
  labelFontSize?: number;
  labelFont?: string;
  labelStyle?: "below" | "above" | "none";
  labelCase?: "uppercase" | "lowercase" | "capitalize" | "none";
  labels?: string;
  labelDays?: string;
  labelHours?: string;
  labelMinutes?: string;
  labelSeconds?: string;
  tz?: string;
  separator?: string;
  separatorFont?: string;
  spacing?: number;
  paddingX?: number;
  paddingY?: number;
  align?: "left" | "center" | "right";
  verticalAlign?: "top" | "middle" | "bottom";
  labelGap?: number;
  showDays?: boolean;
  showHours?: boolean;
  showMinutes?: boolean;
  showSeconds?: boolean;
  padNumbers?: boolean;
  minDigits?: number;
  frames?: number;
  frameDelay?: number;
  shadowColor?: string;
  shadowBlur?: number;
  shadowOffsetX?: number;
  shadowOffsetY?: number;
  expiredText?: string;
  expiredLabel?: string;
}

export function generateCountdownUrl(config: CountdownConfig): string {
  const params = new URLSearchParams();
  
  params.set("time", config.time);
  
  if (config.width !== undefined) params.set("width", String(config.width));
  if (config.height !== undefined) params.set("height", String(config.height));
  if (config.bg) params.set("bg", config.bg.replace("#", ""));
  if (config.color) params.set("color", config.color.replace("#", ""));
  if (config.labelColor) params.set("labelColor", config.labelColor.replace("#", ""));
  if (config.separatorColor) params.set("separatorColor", config.separatorColor.replace("#", ""));
  if (config.fontSize !== undefined) params.set("fontSize", String(config.fontSize));
  if (config.font) params.set("font", config.font);
  if (config.fontWeight) params.set("fontWeight", config.fontWeight);
  if (config.labelFontSize !== undefined) params.set("labelFontSize", String(config.labelFontSize));
  if (config.labelFont) params.set("labelFont", config.labelFont);
  if (config.labelStyle) params.set("labelStyle", config.labelStyle);
  if (config.labelCase) params.set("labelCase", config.labelCase);
  if (config.labels) params.set("labels", config.labels);
  if (config.labelDays) params.set("labelDays", config.labelDays);
  if (config.labelHours) params.set("labelHours", config.labelHours);
  if (config.labelMinutes) params.set("labelMinutes", config.labelMinutes);
  if (config.labelSeconds) params.set("labelSeconds", config.labelSeconds);
  if (config.tz) params.set("tz", config.tz);
  if (config.separator) params.set("separator", config.separator);
  if (config.separatorFont) params.set("separatorFont", config.separatorFont);
  if (config.spacing !== undefined) params.set("spacing", String(config.spacing));
  if (config.paddingX !== undefined) params.set("paddingX", String(config.paddingX));
  if (config.paddingY !== undefined) params.set("paddingY", String(config.paddingY));
  if (config.align) params.set("align", config.align);
  if (config.verticalAlign) params.set("verticalAlign", config.verticalAlign);
  if (config.labelGap !== undefined) params.set("labelGap", String(config.labelGap));
  if (config.showDays !== undefined) params.set("showDays", String(config.showDays));
  if (config.showHours !== undefined) params.set("showHours", String(config.showHours));
  if (config.showMinutes !== undefined) params.set("showMinutes", String(config.showMinutes));
  if (config.showSeconds !== undefined) params.set("showSeconds", String(config.showSeconds));
  if (config.padNumbers !== undefined) params.set("padNumbers", String(config.padNumbers));
  if (config.minDigits !== undefined) params.set("minDigits", String(config.minDigits));
  if (config.frames !== undefined) params.set("frames", String(config.frames));
  if (config.frameDelay !== undefined) params.set("frameDelay", String(config.frameDelay));
  if (config.shadowColor) params.set("shadowColor", config.shadowColor.replace("#", ""));
  if (config.shadowBlur !== undefined) params.set("shadowBlur", String(config.shadowBlur));
  if (config.shadowOffsetX !== undefined) params.set("shadowOffsetX", String(config.shadowOffsetX));
  if (config.shadowOffsetY !== undefined) params.set("shadowOffsetY", String(config.shadowOffsetY));
  if (config.expiredText) params.set("expiredText", config.expiredText);
  if (config.expiredLabel) params.set("expiredLabel", config.expiredLabel);
  
  return `${NECIG_BASE_URL}/countdown?${params.toString()}`;
}

export function getDefaultCountdownConfig(): Partial<CountdownConfig> {
  return {
    width: 600,
    height: 120,
    bg: "1E3A5F",
    color: "ffffff",
    fontSize: 48,
    font: "BebasNeue",
    labelStyle: "below",
    labelCase: "uppercase",
    labels: "Days,Hrs,Mins,Secs",
    separator: ":",
    align: "center",
    verticalAlign: "middle",
    showDays: true,
    showHours: true,
    showMinutes: true,
    showSeconds: true,
    padNumbers: true,
    minDigits: 2,
    frames: 30,
    frameDelay: 1000,
    tz: "Europe/Ljubljana",
  };
}

export function isNecigConfigured(): boolean {
  return !!process.env.NECIG_BASE_URL;
}

export function getNecigBaseUrl(): string {
  return NECIG_BASE_URL;
}
