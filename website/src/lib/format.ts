export const megabytes = (bytes: number) => `${Math.round(bytes / 1e6)} MB`;
export const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
