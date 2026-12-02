import { paradaAsset } from '../lib/assets';

export function Logo() {
  const src = paradaAsset('assets/RutApp-Large.png');
  return (
    <div className="flex flex-col items-center -mt-3">
      <div className="logo-medallion px-3.5 pt-2.5 pb-2.5 flex flex-col items-center">
        <img
          src={src}
          alt="RoutApp Parada"
          className="w-24 h-auto object-contain"
          width={512}
          height={382}
          loading="eager"
          decoding="async"
        />
      </div>
    </div>
  );
}
