// quanto basta per riconoscere i propri dispositivi, non per identificarli
export function deviceName(userAgent: string | null) {
  if (!userAgent) return null
  const system = [
    [/iPhone/, 'iPhone'],
    [/iPad/, 'iPad'],
    [/Android/, 'Android'],
    [/Windows/, 'Windows'],
    [/Macintosh/, 'Mac'],
    [/CrOS/, 'ChromeOS'],
    [/Linux/, 'Linux'],
  ].find(([re]) => (re as RegExp).test(userAgent))?.[1] as string | undefined
  const browser = [
    [/Edg/, 'Edge'],
    [/OPR/, 'Opera'],
    [/SamsungBrowser/, 'Samsung Internet'],
    [/Firefox|FxiOS/, 'Firefox'],
    [/Chrome|CriOS/, 'Chrome'],
    [/Safari/, 'Safari'],
  ].find(([re]) => (re as RegExp).test(userAgent))?.[1] as string | undefined
  return [browser, system].filter(Boolean).join(' · ') || null
}
