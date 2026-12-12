import { redirect } from "next/navigation";

export default function CircleRedirectPage() {
  redirect("/account?tab=circle");
}
