// The server-rendering boot script, registered by the default entry only: `skullet/react/client` leaves it out of the bundle
let scripts: { full: string; stub: string } | null = null;

export const registerBootScript = (full: string, stub: string) => {
  scripts = { full, stub };
};

export const bootScript = () => scripts;
