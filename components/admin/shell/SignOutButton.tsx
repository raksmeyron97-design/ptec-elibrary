import { LogOut } from "lucide-react";

/** Signing out is a POST to its own route, so it stays a real form. */
export default function SignOutButton({ label, className }: { label: string; className: string }) {
  return (
    <form action="/admin/auth/signout" method="POST">
      <button type="submit" className={`${className} focus-field`}>
        <LogOut className="adm-row-ico" aria-hidden="true" />
        <span>{label}</span>
      </button>
    </form>
  );
}
