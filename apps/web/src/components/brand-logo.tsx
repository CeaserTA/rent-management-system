import Image from 'next/image';
import logo from '../../../../img/Modern Rent Management Logo.png';

export function BrandLogo() {
  return (
    <span className="brand-logo">
      <Image
        src={logo}
        alt="Rent Management System"
        fill
        sizes="(max-width: 760px) 240px, 280px"
        className="brand-logo-image"
      />
    </span>
  );
}
