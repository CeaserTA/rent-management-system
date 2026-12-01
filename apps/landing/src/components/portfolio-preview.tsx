import Image from 'next/image';

/** Actual dashboard captures in MIT-licensed Devices.css frames. See THIRD_PARTY_NOTICES.md. */
export function PortfolioPreview() {
  return <figure className="portfolio-scene product-mockups">
    <div className="device-stage">
      <div className="device-canvas">
        <div className="device device-macbook-pro device-spacegray laptop-mockup">
          <div className="device-frame">
            <Image className="device-screen" src="/screenshots/dashboard-desktop.png" width={2200} height={1376} priority alt="Landlord dashboard on a laptop showing cash received, outstanding rent, occupancy and expenses." />
          </div>
          <div className="device-header" aria-hidden="true" />
          <div className="device-power" aria-hidden="true" />
        </div>
        <div className="device device-iphone-14-pro device-black phone-mockup">
          <div className="device-frame"><div className="device-screen">
            <Image src="/screenshots/dashboard-phone.png" width={780} height={1572} priority alt="Landlord dashboard on a phone showing rental metrics and cash collection." />
          </div></div>
          <div className="device-stripe" aria-hidden="true" />
          <div className="device-header" aria-hidden="true" />
          <div className="device-sensors" aria-hidden="true" />
          <div className="device-btns" aria-hidden="true" />
          <div className="device-power" aria-hidden="true" />
          <div className="device-home" aria-hidden="true" />
        </div>
      </div>
    </div>
  </figure>;
}
