import type { APIRoute } from 'astro';
import { handleUpload, handleUploadPresigned, type HandleUploadBody, type HandleUploadPresignedBody } from '@vercel/blob/client';
import { issueSignedToken } from '@vercel/blob';
import { json } from '../../../lib/db';
import { isAdminKey } from '../../../lib/auth';

export const prerender = false;

const TYPES = ['model/gltf-binary', 'model/gltf+json', 'application/octet-stream'];
const MAX = 60 * 1024 * 1024;

/**
 * Which upload flow the store supports. Newer Blob stores authenticate with OIDC
 * (BLOB_STORE_ID, no read-write token) and need presigned uploads; older ones use a token.
 */
function mode(): 'token' | 'presigned' | null {
  if (process.env.BLOB_READ_WRITE_TOKEN) return 'token';
  if (process.env.BLOB_STORE_ID) return 'presigned';
  return null;
}

function check(pathname: string, clientPayload: string | null) {
  if (!isAdminKey(clientPayload)) throw new Error('forbidden');
  if (!/\.(glb|gltf)$/i.test(pathname)) throw new Error('only .glb and .gltf');
}

/** Tells the editor which client upload function to use. */
export const GET: APIRoute = () => json({ mode: mode() });

/**
 * Hands out short lived upload credentials for 3D models. The browser uploads straight to
 * Vercel Blob, so large models never pass through a function.
 */
export const POST: APIRoute = async ({ request }) => {
  const m = mode();
  if (!m) return json({ error: 'Blob storage is not connected to this project' }, { status: 503 });
  let body: unknown;
  try { body = await request.json(); } catch { return json({ error: 'invalid body' }, { status: 400 }); }
  // Reject wrong keys before anything else happens
  const cp = (body as { payload?: { clientPayload?: string | null } }).payload?.clientPayload;
  if (cp !== undefined && !isAdminKey(cp)) return json({ error: 'forbidden' }, { status: 403 });

  try {
    if (m === 'token') {
      const result = await handleUpload({
        body: body as HandleUploadBody,
        request,
        onBeforeGenerateToken: async (pathname, clientPayload) => {
          check(pathname, clientPayload);
          return { allowedContentTypes: TYPES, maximumSizeInBytes: MAX, addRandomSuffix: true };
        }
      });
      return json(result);
    }
    const result = await handleUploadPresigned({
      body: body as HandleUploadPresignedBody,
      request,
      getSignedToken: async (pathname, clientPayload) => {
        check(pathname, clientPayload);
        const token = await issueSignedToken({
          pathname,
          operations: ['put'],
          validUntil: Date.now() + 10 * 60 * 1000,
          allowedContentTypes: TYPES,
          maximumSizeInBytes: MAX
        });
        return { token, urlOptions: { addRandomSuffix: true, allowedContentTypes: TYPES, maximumSizeInBytes: MAX } };
      }
    });
    return json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'upload failed';
    console.error('[upload]', msg);
    return json({ error: msg }, { status: msg === 'forbidden' ? 403 : 400 });
  }
};
