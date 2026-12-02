import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

/** 밝은 바탕(#F5F5F5)에 어두운 점(#111111). 폰 카메라가 잘 읽는 조합 */
export function QrCode({ text, className = '' }: { text: string; className?: string }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    let alive = true;
    QRCode.toString(text, {
      type: 'svg',
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#111111', light: '#F5F5F5' },
    })
      .then((s) => alive && setSvg(s))
      .catch(() => alive && setSvg(''));
    return () => {
      alive = false;
    };
  }, [text]);
  return (
    <div
      className={`qr ${className}`}
      role="img"
      aria-label={`QR 코드: ${text}`}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
