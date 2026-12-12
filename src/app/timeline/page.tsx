import { redirect } from "next/navigation";

export default function TimelineRedirectPage() {
  redirect("/account?tab=timeline");
}
