import { BookOpen, LogOut } from "lucide-react";
import Link from "next/link";
import { signOut } from "@/app/auth/actions";

export function Brand() {
  return <Link href="/" className="brand"><span className="brand-icon"><BookOpen size={18} strokeWidth={2.1} /></span> Practice Desk</Link>;
}

export function SiteHeader({ signedIn = false }: { signedIn?: boolean }) {
  return (
    <header className="site-header">
      <div className="wrap header-inner">
        <Brand />
        {signedIn ? (
          <nav aria-label="Main navigation">
            <Link href="/papers">Papers</Link>
            <Link href="/dashboard">My progress</Link>
            <form action={signOut}>
              <button className="quiet-button header-signout" type="submit" title="Sign out" aria-label="Sign out"><LogOut size={17} /></button>
            </form>
          </nav>
        ) : <span className="site-label">CTET Paper I</span>}
      </div>
    </header>
  );
}
