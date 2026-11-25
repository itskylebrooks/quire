import { buildExport } from '@features/account/export';
import { errorText } from '@i18n/fail';
import { getAdminClient } from '@shared/lib/supabase/admin';
import { clientWithViewer } from '@shared/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** Download everything you put into Quire, as JSON. */
export async function GET() {
  const { supabase, userId } = await clientWithViewer();
  if (!userId) {
    return new Response(await errorText('signIn'), {
      status: 401,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  try {
    // Every query is filtered to the signed-in user's own rows. The service role also reaches
    // comments on posts that are hidden or gone private since; without it, RLS decides.
    const data = await buildExport(getAdminClient() ?? supabase, userId);
    const date = data.exportedAt.slice(0, 10);
    return new Response(JSON.stringify(data, null, 2), {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="quire-${data.profile.handle}-${date}.json"`,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return new Response('Could not prepare the export. Try again.', {
      status: 500,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
}
