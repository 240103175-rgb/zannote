import { redirect } from "next/navigation";

/** The admin area moved out of the user workspace (#319): /admin, behind its own login. */
export default function OldAdmin(): never {
  redirect("/admin");
}
