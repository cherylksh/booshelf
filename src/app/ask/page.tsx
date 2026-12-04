import { redirect } from "next/navigation";
/** Ask the librarian now lives on the landing page; keep old links working. */
export default function AskRedirect() {
  redirect("/");
}
