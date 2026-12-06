import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ authenticated: false }, { status: 200 });
  }

  const [{ data: profile }, { data: rawPosts, error }] = await Promise.all([
    supabase
      .from("profiles")
      .select("display_name, handle")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("posts")
      .select(
        `
        id,
        kind,
        caption,
        audience,
        created_at,
        post_responses (
          id,
          author_id,
          body,
          created_at,
          author:profiles!post_responses_author_id_fkey (
            display_name
          )
        )
      `
      )
      .eq("author_id", user.id)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const posts = (rawPosts ?? []).map((post) => {
    const responses = (post.post_responses ?? [])
      .slice()
      .sort(
        (a, b) =>
          new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      )
      .map((r) => {
        const respAuthor = Array.isArray(r.author) ? r.author[0] : r.author;
        return {
          id: r.id,
          authorName: respAuthor?.display_name ?? "Member",
          body: r.body,
          createdAt: r.created_at,
        };
      });

    return {
      id: post.id,
      kind: post.kind as "photo" | "checkin",
      caption: post.caption ?? "",
      audience: post.audience as "all_friends" | "close_circle",
      createdAt: post.created_at,
      responses,
    };
  });

  return NextResponse.json(
    {
      authenticated: true,
      profile,
      posts,
    },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}
