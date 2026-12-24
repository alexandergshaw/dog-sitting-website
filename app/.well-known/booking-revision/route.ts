// Identify the build that actually answered a smoke test on the custom domain.
export const dynamic = 'force-dynamic';

export function GET() {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA ?? '';
  return Response.json({ revision: /^[0-9a-f]{40}$/.test(sha) ? sha : null }, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
