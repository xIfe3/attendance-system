import Image from "next/image";
import Link from "next/link";

interface UniversityBrandProps {
  className?: string;
}

export function UniversityBrand({ className = "" }: UniversityBrandProps) {
  return (
    <Link
      className={`brand-lockup ${className}`.trim()}
      href="/"
      aria-label="Godfrey Okoye University Attendance home"
    >
      <Image
        className="brand-logo"
        src="/gou-university-logo.png"
        alt="Godfrey Okoye University"
        width={196}
        height={40}
        priority
      />
      <span className="brand-app-name">Attendance</span>
    </Link>
  );
}
