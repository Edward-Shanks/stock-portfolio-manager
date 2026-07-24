import { redirect } from "next/navigation";

export default function ImportRedirectPage() {
  redirect("/reports?tab=import");
}
