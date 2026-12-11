// A picture of the store, shown from the host's bytes: `<img>` sends no token, so the page
// fetches the thumbnail through the client and shows it from a local address, which the
// client holds until the picture is gone from the page. A grey ground until then, and if the
// host has no bytes for it.
import { useEffect, useState } from "preact/hooks";
import { artifactPath, IDENTITY, type Client } from "../../api/client";

/** The edge of a tile's thumbnail, in pixels. */
export const TILE_EDGE = 320;

/** The local address of a stored picture's thumbnail, once fetched. */
export function useStored(client: Client, id: string | null | undefined, edge = TILE_EDGE): string | undefined {
  const [src, setSrc] = useState<string | undefined>(undefined);
  useEffect(() => {
    setSrc(undefined);
    if (!id || !IDENTITY.test(id)) return;
    const stop = new AbortController();
    client.blobUrl(artifactPath(id, edge), stop.signal).then(
      (url) => !stop.signal.aborted && setSrc(url),
      () => undefined,
    );
    return () => stop.abort();
  }, [client, id, edge]);
  return src;
}

export function StoredPicture({ client, id, alt = "", class: name = "stored" }: { client: Client; id: string; alt?: string; class?: string }) {
  const src = useStored(client, id);
  return <span class={name}>{src ? <img class={`${name}__img`} src={src} alt={alt} /> : null}</span>;
}
