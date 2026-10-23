export function humanize(value: string) { return value.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase()); }
export function StatusBadge({ value }: { value: string }) { return <span className={`badge badge-${value.toLowerCase().replace(/ /g, "_")}`}><span/>{humanize(value)}</span>; }
