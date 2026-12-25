/** What stands after the "?" in an address. Written twice, "?q=a&q=b", a word comes as a list. */
export type Asked = Record<string, string | string[] | undefined>;
export const first = (value: string | string[] | undefined): string | undefined => (Array.isArray(value) ? value[0] : value);
