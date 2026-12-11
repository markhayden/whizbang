// What a B4b result reads beside its record (plan mU, task B4b; task H1's routes): a band
// profile's, a series' or a plan's data, and what a mask carries beside its planes. Each is
// read once a page, through the client's artifact fetches, so it takes one of the tab's two
// places for pictures and waits out a 429 as a picture does. A read that fails is forgotten,
// so the next page asks again.
import { useEffect, useState } from "preact/hooks";
import { IDENTITY, type Client } from "../api/client";

const read = new Map<string, Promise<unknown>>();

/** The JSON of one artifact route, once a page. */
export function readJson(client: Client, path: string): Promise<unknown> {
  let asked = read.get(path);
  if (!asked) {
    asked = client
      .artifactBytes(path)
      .then((blob) => blob.text())
      .then((text) => JSON.parse(text) as unknown);
    asked.catch(() => read.delete(path));
    read.set(path, asked);
  }
  return asked;
}

// An identity is `sha256:` and hex alone (IDENTITY), so it goes into a path as it is.
export const dataPath = (id: string) => `/api/artifacts/${id}/data`;
export const maskDataPath = (id: string) => `/api/artifacts/${id}/mask-data`;

/** What was read, by path; a path not read yet is missing, one that failed holds its error. */
export type Readings = Record<string, unknown>;

/** Every path's JSON, as each arrives. */
export function useReadings(client: Client, paths: string[]): Readings {
  const [readings, setReadings] = useState<Readings>({});
  const key = paths.join("\n");
  useEffect(() => {
    setReadings({});
    let gone = false;
    for (const path of paths) {
      const id = path.split("/")[3] ?? "";
      if (!IDENTITY.test(id)) continue;
      readJson(client, path).then(
        (value) => !gone && setReadings((now) => ({ ...now, [path]: value })),
        (error: unknown) => !gone && setReadings((now) => ({ ...now, [path]: error instanceof Error ? error : new Error(String(error)) })),
      );
    }
    return () => {
      gone = true;
    };
  }, [client, key]);
  return readings;
}
