export function readableAccent(color: string) {
  const rgb = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16))
  const luminance = (values: number[]) => values.map(value => {
    const channel = value / 255
    return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4
  }).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0)
  let result = rgb
  while (luminance(result) > .12) result = result.map(value => Math.max(0, Math.floor(value * .88)))
  return `#${result.map(value => value.toString(16).padStart(2, "0")).join("")}`
}
