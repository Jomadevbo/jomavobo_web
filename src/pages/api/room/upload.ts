import type { APIRoute } from 'astro';
import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { json } from '../../../lib/db';
import { isAdminKey } from '../../../lib/auth';

export const prerender = false;

/**
 * Hands out short lived upload tokens for 3D models. The browser uploads straight to
 * Vercel Blob, so large models never pass through a function. Needs BLOB_READ_WRITE_TOKEN.
 */
export const POST: APIRoute = async ({ request }) => {
  let body: HandleUploadBody;
  try { body = (await request.json()) as HandleUploadBody; } catch { return json({ error: 'invalid body' }, { status: 400 }); }
  // Reject wrong keys before anything else happens
  const payload = (body as { type?: string; payload?: { clientPayload?: string | null } });
  if (payload.type === 'blob.generate-client-token' && !isAdminKey(payload.payload?.clientPayload)) return json({ error: 'forbidden' }, { status: 403 });
  if (!process.env.BLOB_READ_WRITE_TOKEN) return json({ error: 'Blob storage is not connected (BLOB_READ_WRITE_TOKEN missing)' }, { status: 503 });
  try {
    const result = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        if (!isAdminKey(clientPayload)) throw new Error('forbidden');
        if (!/\.(glb|gltf)$/i.test(pathname)) throw new Error('only .glb and .gltf');
        return {
          allowedContentTypes: ['model/gltf-binary', 'model/gltf+json', 'application/octet-stream'],
          maximumSizeInBytes: 60 * 1024 * 1024,
          addRandomSuffix: true
        };
      }
    });
    return json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'upload failed';
    return json({ error: msg }, { status: msg === 'forbidden' ? 403 : 400 });
  }
};
